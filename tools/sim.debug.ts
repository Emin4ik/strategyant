import { createGame } from '../src/sim/game';
import { BUILDINGS } from '../src/sim/data';
const cfg = { mode: 'skirmish' as const, seed: Number(process.argv[2] ?? 42), mapSize: 'medium' as const, startRes: 'standard' as const,
  players: [ { faction: 'black', ai: true, difficulty: 'normal' as const }, { faction: 'fire', ai: true, difficulty: 'normal' as const }, { faction: 'carpenter', ai: true, difficulty: 'normal' as const }, { faction: 'weaver', ai: true, difficulty: 'hard' as const } ] };
const w = createGame(cfg);
const t0 = performance.now();
let last = t0;
for (let i = 0; i < 20 * 60 * 20; i++) {
  w.update();
  w.events.length = 0;
  if (i % (20 * 120) === 0 || w.over) {
    const now = performance.now();
    console.log(`t=${Math.round(w.time)}s ms/tick=${((now - last) / (20*120)).toFixed(2)} units=${w.units.length} nodes=${w.nodes.length}`);
    last = now;
    for (const p of w.players) {
      const b = w.buildings.filter(b => b.owner === p.id).map(b => b.type + (b.built ? '' : '*'));
      const u = w.units.filter(u => u.owner === p.id);
      console.log(`  P${p.id} ${p.faction} alive=${p.alive} res=${Object.values(p.res).map(Math.round).join('/')} pop=${p.popUsed}/${p.popCap} units=${u.length} workers=${u.filter(x=>x.type==='worker').length} idleW=${u.filter(x=>x.type==='worker'&&x.order.type==='idle').length} b=[${b.join(',')}] up=${p.upgrades.join(',')} k=${p.stats.killed} l=${p.stats.lost}`);
    }
    if (w.over) { console.log('OVER winner', w.winner); break; }
  }
}
console.log('total s', ((performance.now() - t0) / 1000).toFixed(1), 'expansions', w.pathfinder.expansions);
void BUILDINGS;
