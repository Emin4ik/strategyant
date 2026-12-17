// Procedural "Backyard Garden" map generation.
import { Rng, makeNoise } from './rng';
import type { NodeArt, ResType } from './types';

export const TILE = 32;
export const T_SOIL = 0;
export const T_GRASS = 1;
export const T_PEBBLE = 2;
export const T_WATER = 3;
export const T_ROOT = 4;

export const MAP_SIZES = { small: 80, medium: 100, large: 128 } as const;

export interface GameMap {
  w: number;
  h: number;
  seed: number;
  tiles: Uint8Array;
  /** 1 where terrain blocks ground movement. */
  terrainBlock: Uint8Array;
  /** Building occupancy count per tile. */
  occ: Uint8Array;
  starts: { x: number; y: number }[];
  center: { x: number; y: number };
}

export interface NodeSpawn {
  rtype: ResType;
  art: NodeArt;
  x: number;
  y: number;
  amount: number;
}

export interface CreatureSpawn {
  type: string;
  x: number;
  y: number;
}

export interface MapResult {
  map: GameMap;
  nodes: NodeSpawn[];
  creatures: CreatureSpawn[];
  waspNest: { x: number; y: number };
}

export function isBlocked(map: GameMap, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return true;
  const i = ty * map.w + tx;
  return map.terrainBlock[i] === 1 || map.occ[i] > 0;
}

export function generateMap(seed: number, size: number, nPlayers: number): MapResult {
  const rng = new Rng(seed);
  const w = size, h = size;
  const tiles = new Uint8Array(w * h);
  const nGrass = makeNoise(seed + 11);
  const nRock = makeNoise(seed + 23);
  const nWater = makeNoise(seed + 37);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let t = T_SOIL;
      if (nGrass(x / 14, y / 14) > 0.56) t = T_GRASS;
      if (nRock(x / 9, y / 9) > 0.7) t = T_PEBBLE;
      if (nWater(x / 13, y / 13) > 0.74) t = T_WATER;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) t = T_PEBBLE;
      tiles[i] = t;
    }
  }
  // Roots: random walks.
  const nRoots = Math.floor(size / 14);
  for (let r = 0; r < nRoots; r++) {
    let x = rng.int(4, w - 5), y = rng.int(4, h - 5);
    let a = rng.range(0, Math.PI * 2);
    const len = rng.int(12, 26);
    for (let s = 0; s < len; s++) {
      a += rng.range(-0.5, 0.5);
      x = Math.max(2, Math.min(w - 3, Math.round(x + Math.cos(a))));
      y = Math.max(2, Math.min(h - 3, Math.round(y + Math.sin(a))));
      tiles[y * w + x] = T_ROOT;
    }
  }

  const inset = Math.round(size * 0.15);
  const corners = [
    { x: inset, y: inset },
    { x: w - 1 - inset, y: h - 1 - inset },
    { x: w - 1 - inset, y: inset },
    { x: inset, y: h - 1 - inset },
  ];
  const starts = corners.slice(0, Math.max(2, Math.min(4, nPlayers)));
  const center = { x: Math.floor(w / 2), y: Math.floor(h / 2) };

  const clear = (cx: number, cy: number, r: number) => {
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) {
          const i = y * w + x;
          if (tiles[i] !== T_SOIL && tiles[i] !== T_GRASS) tiles[i] = T_SOIL;
        }
      }
  };
  const carve = (ax: number, ay: number, bx: number, by: number, r: number) => {
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const wob = Math.sin(t * Math.PI * 3 + seed) * 3;
      clear(Math.round(ax + (bx - ax) * t + wob * 0.3), Math.round(ay + (by - ay) * t - wob * 0.3), r);
    }
  };
  for (const c of corners) {
    clear(c.x, c.y, 11);
    carve(c.x, c.y, center.x, center.y, 2);
  }
  // Ring roads between neighbouring corners give alternative attack routes.
  carve(corners[0].x, corners[0].y, corners[2].x, corners[2].y, 1);
  carve(corners[2].x, corners[2].y, corners[1].x, corners[1].y, 1);
  carve(corners[1].x, corners[1].y, corners[3].x, corners[3].y, 1);
  carve(corners[3].x, corners[3].y, corners[0].x, corners[0].y, 1);
  clear(center.x, center.y, 7);

  const terrainBlock = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) terrainBlock[i] = tiles[i] === T_PEBBLE || tiles[i] === T_WATER || tiles[i] === T_ROOT ? 1 : 0;

  // Flood fill from start 0: unreachable pockets become rock so nothing spawns there.
  const reach = new Uint8Array(w * h);
  const stack = [starts[0].y * w + starts[0].x];
  reach[stack[0]] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!reach[j] && !terrainBlock[j]) {
        reach[j] = 1;
        stack.push(j);
      }
    }
  }
  for (let i = 0; i < w * h; i++)
    if (!reach[i] && !terrainBlock[i]) {
      terrainBlock[i] = 1;
      tiles[i] = T_PEBBLE;
    }

  const map: GameMap = { w, h, seed, tiles, terrainBlock, occ: new Uint8Array(w * h), starts, center };

  // ---- Resources ----
  const nodes: NodeSpawn[] = [];
  const taken: { x: number; y: number }[] = [];
  const free = (tx: number, ty: number, minDist = 1.6) => {
    if (tx < 2 || ty < 2 || tx >= w - 2 || ty >= h - 2) return false;
    if (terrainBlock[ty * w + tx]) return false;
    for (const t of taken) if (Math.hypot(t.x - tx, t.y - ty) < minDist) return false;
    return true;
  };
  const place = (rtype: ResType, art: NodeArt, cx: number, cy: number, amount: number, spread: number) => {
    for (let tries = 0; tries < 40; tries++) {
      const tx = Math.round(cx + rng.range(-spread, spread));
      const ty = Math.round(cy + rng.range(-spread, spread));
      if (!free(tx, ty)) continue;
      if (corners.some((s) => Math.hypot(s.x - tx, s.y - ty) < 4.5)) continue;
      taken.push({ x: tx, y: ty });
      nodes.push({ rtype, art, x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2, amount });
      return true;
    }
    return false;
  };

  for (const s of corners) {
    const ax = center.x - s.x, ay = center.y - s.y;
    const al = Math.hypot(ax, ay) || 1;
    const away = { x: -ax / al, y: -ay / al };
    const side = { x: -away.y, y: away.x };
    const at = (fwd: number, sd: number) => ({ x: s.x + away.x * fwd + side.x * sd, y: s.y + away.y * fwd + side.y * sd });
    let p = at(2, 7);
    for (let i = 0; i < 4; i++) place('plant', 'leaf', p.x, p.y, 800, 2);
    p = at(2, -7);
    for (let i = 0; i < 4; i++) place('food', 'seed', p.x, p.y, 600, 2);
    p = at(6.5, 0);
    for (let i = 0; i < 2; i++) place('water', 'droplet', p.x, p.y, 350, 2);
    p = at(-5, 4);
    place('protein', 'carcass', p.x, p.y, 280, 1.5);
    p = at(-6, -4);
    place('food', 'honeydew', p.x, p.y, 500, 1.5);
  }
  // Expansion fields between bases and the centre.
  const fields: { x: number; y: number }[] = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length];
    fields.push({ x: (a.x * 2 + center.x) / 3, y: (a.y * 2 + center.y) / 3 });
    fields.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  const richArts: [ResType, NodeArt, number][] = [
    ['food', 'fruit', 900],
    ['food', 'mushroom', 600],
    ['food', 'crumb', 700],
    ['plant', 'leaf', 700],
    ['water', 'droplet', 500],
    ['protein', 'carcass', 400],
  ];
  for (const f of fields) {
    for (let k = 0; k < 4; k++) {
      const [rt, art, amt] = richArts[(k + Math.floor(f.x + f.y)) % richArts.length];
      place(rt, art, f.x, f.y, amt, 4);
    }
  }
  // Treasure at the centre.
  place('food', 'fruit', center.x, center.y, 2500, 1);
  place('food', 'honeydew', center.x, center.y, 900, 3);
  place('protein', 'carcass', center.x, center.y, 700, 3);

  // ---- Wildlife ----
  const creatures: CreatureSpawn[] = [];
  const farFromStarts = (tx: number, ty: number, d: number) => corners.every((s) => Math.hypot(s.x - tx, s.y - ty) > d);
  const spawnCreature = (type: string, cx: number, cy: number, spread: number, minStartDist: number) => {
    for (let tries = 0; tries < 60; tries++) {
      const tx = Math.round(cx + rng.range(-spread, spread));
      const ty = Math.round(cy + rng.range(-spread, spread));
      if (tx < 3 || ty < 3 || tx >= w - 3 || ty >= h - 3) continue;
      if (terrainBlock[ty * w + tx]) continue;
      if (!farFromStarts(tx, ty, minStartDist)) continue;
      creatures.push({ type, x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 });
      return;
    }
  };
  spawnCreature('centipede', center.x, center.y, 2, 0);
  for (const f of fields) {
    spawnCreature(rng.next() < 0.5 ? 'spider' : 'beetle', f.x, f.y, 5, size * 0.2);
  }
  for (let i = 0; i < 3; i++) spawnCreature('antlion', rng.range(10, w - 10), rng.range(10, h - 10), 3, size * 0.25);
  for (let i = 0; i < 2; i++) spawnCreature('mantis', rng.range(10, w - 10), rng.range(10, h - 10), 3, size * 0.3);
  for (let i = 0; i < 2; i++) spawnCreature('spider', rng.range(10, w - 10), rng.range(10, h - 10), 3, size * 0.28);
  for (const f of fields.filter((_, i) => i % 2 === 1)) {
    for (let k = 0; k < 4; k++) spawnCreature('aphid', f.x + 3, f.y + 3, 3, size * 0.15);
  }
  const waspNest = { x: (center.x + 0.5) * TILE, y: 3.5 * TILE };
  return { map, nodes, creatures, waspNest };
}
