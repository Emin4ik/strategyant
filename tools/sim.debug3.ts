import { createGame } from '../src/sim/game';
const cfg = { mode: 'skirmish' as const, seed: 42, mapSize: 'medium' as const, startRes: 'standard' as const,
  players: [ { faction: 'black', ai: true, difficulty: 'normal' as const }, { faction: 'fire', ai: true, difficulty: 'normal' as const }, { faction: 'carpenter', ai: true, difficulty: 'normal' as const }, { faction: 'weaver', ai: true, difficulty: 'hard' as const } ] };
const w = createGame(cfg);
const deaths: Record<string, number> = {};
const orig = (w as any).killUnit.bind(w);
(w as any).killUnit = (u: any, ko: number, src: any) => { if (!u.dead) { const k = `${u.owner}:${u.type} by ${ko}:${src?.type ?? (ko===-1?'nature/burn':'?')}`; deaths[k] = (deaths[k] ?? 0) + 1; } orig(u, ko, src); };
for (let i = 0; i < 20 * 600; i++) { w.update(); w.events.length = 0; }
console.log(Object.entries(deaths).sort((a,b)=>b[1]-a[1]).slice(0,30));
