import { createGame } from '../src/sim/game';
const cfg = { mode: 'skirmish' as const, seed: 42, mapSize: 'medium' as const, startRes: 'standard' as const,
  players: [ { faction: 'black', ai: false, difficulty: 'normal' as const }, { faction: 'fire', ai: true, difficulty: 'normal' as const } ] };
const w = createGame(cfg);
const ws = w.units.filter(u => u.owner === 0 && u.type === 'worker');
for (let i = 0; i < 20 * 40; i++) {
  w.update();
  if (i % 40 === 0) {
    const u = ws[0];
    console.log(Math.round(w.time), u.order.type, u.order.targetId, Math.round(u.x), Math.round(u.y), 'cargo', u.cargo, 'path', u.path?.length, u.pathPending, 'gT', u.gatherT.toFixed(2), 'v', Math.round(u.vx), Math.round(u.vy), 'res', Math.round(w.players[0].res.food));
  }
}
