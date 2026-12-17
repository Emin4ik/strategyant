import { describe, expect, it } from 'vitest';
import { deserialize, serialize } from '../src/sim/game';
import { TILE } from '../src/sim/map';
import { createGame } from '../src/sim/game';
import { game, run, cfg } from './helpers';

describe('economy', () => {
  it('starting workers gather and deliver food', () => {
    const w = game();
    const p = w.players[0];
    const start = p.stats.gathered;
    run(w, 60);
    expect(p.stats.gathered).toBeGreaterThan(start + 40);
  });

  it('trains a worker from the queen chamber', () => {
    const w = game();
    const q = w.buildings.find((b) => b.owner === 0 && b.type === 'queen')!;
    const before = w.units.filter((u) => u.owner === 0 && u.type === 'worker').length;
    expect(w.cmdTrain(0, q.id, 'worker')).toBeNull();
    run(w, 15);
    expect(w.units.filter((u) => u.owner === 0 && u.type === 'worker').length).toBe(before + 1);
  });

  it('workers construct a nursery that raises population', () => {
    const w = game({ startRes: 'high' });
    const p = w.players[0];
    const workers = w.units.filter((u) => u.owner === 0 && u.type === 'worker').map((u) => u.id);
    const cap = p.popCap;
    let placed = false;
    const sx = Math.floor(p.startX / TILE), sy = Math.floor(p.startY / TILE);
    for (let r = 4; r < 12 && !placed; r++) {
      for (let a = 0; a < 16 && !placed; a++) {
        const tx = sx + Math.round(Math.cos(a) * r), ty = sy + Math.round(Math.sin(a) * r);
        if (!w.placementError(0, 'nursery', tx, ty)) placed = typeof w.cmdBuild(0, workers.slice(0, 2), 'nursery', tx, ty) !== 'string';
      }
    }
    expect(placed).toBe(true);
    run(w, 45);
    expect(p.popCap).toBe(cap + 10);
  });
});

describe('combat', () => {
  it('a squad of soldiers kills a spider', () => {
    const w = game();
    const p = w.players[0];
    const ids: number[] = [];
    for (let i = 0; i < 6; i++) ids.push(w.spawnUnit(0, 'soldier', p.startX + 80 + i * 12, p.startY + 80).id);
    const spider = w.spawnUnit(-1, 'spider', p.startX + 200, p.startY + 80);
    spider.homeX = spider.x;
    spider.homeY = spider.y;
    w.cmdAttack(0, ids, spider.id);
    run(w, 25);
    expect(spider.dead).toBe(true);
  });

  it('killing the queen eliminates a colony and ends the game', () => {
    const w = game();
    const rivalQueen = w.units.find((u) => u.owner === 1 && u.type === 'queen')!;
    w.damage(rivalQueen, 1e6, null, 0);
    run(w, 1);
    expect(w.players[1].alive).toBe(false);
    expect(w.over).toBe(true);
    expect(w.winner).toBe(0);
  });

  it('losing your own queen is a defeat', () => {
    const w = game();
    const q = w.units.find((u) => u.owner === 0 && u.type === 'queen')!;
    w.damage(q, 1e6, null, 1);
    run(w, 1);
    expect(w.over).toBe(true);
    expect(w.winner).toBe(-1);
  });
});

describe('fog of war', () => {
  it('hides the rival base at the start', () => {
    const w = game();
    run(w, 1);
    const rival = w.players[1];
    expect(w.isVisibleTo(0, w.players[0].startX, w.players[0].startY)).toBe(true);
    expect(w.isVisibleTo(0, rival.startX, rival.startY)).toBe(false);
  });
});

describe('save and load', () => {
  it('round-trips a game in progress', () => {
    const w = game();
    run(w, 30);
    const data = JSON.parse(JSON.stringify(serialize(w)));
    const w2 = deserialize(data);
    expect(w2.time).toBeCloseTo(w.time);
    expect(w2.units.length).toBe(w.units.length);
    expect(w2.buildings.length).toBe(w.buildings.length);
    expect(w2.players[0].res).toEqual(w.players[0].res);
    expect(Array.from(w2.fog[0].explored)).toEqual(Array.from(w.fog[0].explored));
    run(w2, 10);
    expect(w2.time).toBeGreaterThan(w.time);
  });
});

describe('enemy AI', () => {
  it('four AI colonies build bases and fight without errors', () => {
    const w = createGame(cfg({
      seed: 42,
      mapSize: 'medium',
      players: [
        { faction: 'black', ai: true, difficulty: 'normal' },
        { faction: 'army', ai: true, difficulty: 'hard' },
        { faction: 'leafcutter', ai: true, difficulty: 'normal' },
        { faction: 'weaver', ai: true, difficulty: 'expert' },
      ],
    }));
    const t0 = performance.now();
    run(w, 480);
    const ms = performance.now() - t0;
    for (const p of w.players) {
      expect(w.buildings.filter((b) => b.owner === p.id && b.built).length).toBeGreaterThan(3);
    }
    expect(w.players.reduce((s, p) => s + p.stats.killed, 0)).toBeGreaterThan(0);
    // 9600 ticks with ~150 units should stay well under real time.
    expect(ms).toBeLessThan(20000);
  }, 30000);

  it('survival mode spawns waves against the player', () => {
    const w = game({ mode: 'survival', players: [{ faction: 'army', ai: false, difficulty: 'normal' }] });
    run(w, 200);
    expect(w.survival.wave).toBeGreaterThan(0);
  });
});
