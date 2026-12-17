// Computer opponent. Each AI colony runs its own controller with a faction personality.
import { BUILDINGS, DIFFICULTY, FACTIONS, RESEARCH, unitDef, type AIStyle } from './data';
import { TILE } from './map';
import { NATURE, makeOrder, type ResType, type Unit } from './types';
import { DT, type AIHook, type Player, type World } from './world';

const BUILD_ORDERS: Record<AIStyle, string[]> = {
  balanced: ['hatchery', 'nursery', 'barracks', 'farm', 'research', 'nursery', 'tower', 'storage', 'barracks', 'nursery', 'healing', 'farm', 'nursery', 'tower', 'watchtower', 'nursery'],
  aggressive: ['hatchery', 'barracks', 'nursery', 'barracks', 'research', 'nursery', 'farm', 'nursery', 'storage', 'tower', 'nursery', 'barracks', 'nursery'],
  swarm: ['hatchery', 'barracks', 'nursery', 'nursery', 'farm', 'barracks', 'research', 'nursery', 'storage', 'nursery', 'barracks', 'nursery'],
  defensive: ['hatchery', 'nursery', 'tunnel', 'barracks', 'tower', 'research', 'farm', 'tower', 'nursery', 'healing', 'tunnel', 'tower', 'storage', 'nursery', 'barracks', 'nursery'],
  economic: ['hatchery', 'farm', 'nursery', 'farm', 'barracks', 'research', 'farm', 'nursery', 'storage', 'tower', 'nursery', 'barracks', 'healing', 'nursery'],
  raider: ['hatchery', 'nursery', 'barracks', 'watchtower', 'research', 'farm', 'nursery', 'storage', 'barracks', 'tower', 'nursery', 'nursery'],
};

const ARMY_MIX: Record<AIStyle, [string, number][]> = {
  balanced: [['soldier', 4], ['spitter', 3], ['major', 2], ['$unique', 1]],
  aggressive: [['$unique', 4], ['soldier', 4], ['spitter', 2]],
  swarm: [['$unique', 6], ['soldier', 3], ['spitter', 1]],
  defensive: [['major', 3], ['$unique', 3], ['spitter', 3], ['soldier', 1]],
  economic: [['soldier', 3], ['spitter', 3], ['$unique', 3], ['major', 1]],
  raider: [['$unique', 5], ['soldier', 3], ['spitter', 2]],
};

const RESEARCH_ORDER: Record<AIStyle, string[]> = {
  balanced: ['mandibles', 'carry', 'exoskeleton', 'venom', 'swiftLegs', 'eggs', 'queenHealth', 'nightVision'],
  aggressive: ['mandibles', 'swiftLegs', 'eggs', 'venom', 'exoskeleton', 'carry', 'queenHealth', 'nightVision'],
  swarm: ['swiftLegs', 'mandibles', 'eggs', 'carry', 'exoskeleton', 'venom', 'queenHealth', 'nightVision'],
  defensive: ['exoskeleton', 'venom', 'queenHealth', 'carry', 'mandibles', 'eggs', 'swiftLegs', 'nightVision'],
  economic: ['carry', 'eggs', 'exoskeleton', 'mandibles', 'venom', 'queenHealth', 'swiftLegs', 'nightVision'],
  raider: ['venom', 'swiftLegs', 'nightVision', 'carry', 'mandibles', 'exoskeleton', 'eggs', 'queenHealth'],
};

const WAVE_SCALE: Record<AIStyle, number> = { balanced: 1, aggressive: 0.8, swarm: 0.9, defensive: 1.3, economic: 1.15, raider: 0.85 };

export interface AIState {
  pid: number;
  buildIdx: number;
  nextAttackT: number;
  attacking: boolean;
  waveStart: number;
  targetPid: number;
  trainIdx: number;
  scoutIdx: number;
  regroupT: number;
}

export class AIController implements AIHook {
  s: AIState;
  private thinkT: number;

  constructor(world: World, pid: number, state?: AIState) {
    const p = world.players[pid];
    const diff = DIFFICULTY[p.difficulty];
    const style = FACTIONS[p.faction].aiStyle;
    this.s = state ?? {
      pid, buildIdx: 0, nextAttackT: diff.firstAttack * (style === 'aggressive' || style === 'swarm' ? 0.85 : style === 'defensive' ? 1.2 : 1),
      attacking: false, waveStart: 0, targetPid: -1, trainIdx: 0, scoutIdx: 0, regroupT: 0,
    };
    this.thinkT = pid * 0.13;
  }

  serialize(): AIState {
    return { ...this.s };
  }

  update(world: World): void {
    this.thinkT -= DT;
    if (this.thinkT > 0) return;
    const p = world.players[this.s.pid];
    if (!p.alive || world.over) return;
    const diff = DIFFICULTY[p.difficulty];
    this.thinkT = diff.think;
    const style = FACTIONS[p.faction].aiStyle;
    const mine = world.units.filter((u) => !u.dead && u.owner === p.id);
    const workers = mine.filter((u) => u.type === 'worker');
    const army = mine.filter((u) => u.type !== 'worker' && u.type !== 'queen' && u.type !== 'scout' && unitDef(u.type).damage > 0);
    this.economy(world, p, workers, style);
    this.construct(world, p, workers, style);
    this.research(world, p, style);
    this.train(world, p, army, style);
    this.military(world, p, army, mine, style);
    this.scout(world, p, mine);
  }

  // ---------------------------------------------------------------- economy

  private economy(world: World, p: Player, workers: Unit[], style: AIStyle) {
    const nBuildings = world.buildings.filter((b) => !b.dead && b.owner === p.id).length;
    const target = Math.min(30, 9 + nBuildings * 2 + (style === 'economic' ? 4 : 0));
    if (workers.length < target) {
      const producers = world.buildings.filter((b) => !b.dead && b.owner === p.id && b.built && (b.type === 'queen' || b.type === 'hatchery'));
      for (const b of producers) {
        if (b.queue.length < 2 && workers.length + b.queue.length < target) {
          world.cmdTrain(p.id, b.id, 'worker');
          break;
        }
      }
    }
    // Assign idle workers by resource demand.
    const counts: Record<ResType, number> = { food: 0, plant: 0, protein: 0, water: 0 };
    for (const w of workers) {
      const n = world.byId.get(w.order.targetId);
      if ((w.order.type === 'gather' || w.order.type === 'return') && n && n.kind === 'resource') counts[n.rtype]++;
      else if (w.cargoType && w.order.type === 'return') counts[w.cargoType]++;
    }
    const want: Record<ResType, number> = { food: 0.36, plant: 0.38, water: 0.15, protein: 0.11 };
    for (const r of Object.keys(want) as ResType[]) {
      if (p.res[r] > 900) want[r] *= 0.35;
      else if (p.res[r] > 500) want[r] *= 0.7;
      else if (p.res[r] < 100) want[r] += 0.12;
    }
    // Rebalance: move one worker per think from a glutted resource to the scarcest one.
    {
      const total = Math.max(1, workers.length);
      let over: ResType | null = null;
      let under: ResType | null = null;
      let mo = 0.1;
      let mu = 0.1;
      for (const r of Object.keys(want) as ResType[]) {
        const d = counts[r] / total - want[r];
        if (d > mo) { mo = d; over = r; }
        if (-d > mu) { mu = -d; under = r; }
      }
      if (over && under) {
        const mover = workers.find((w) => w.order.type === 'gather' && w.cargo === 0 && (world.byId.get(w.order.targetId) as { rtype?: ResType } | undefined)?.rtype === over);
        const node = mover ? this.safeNode(world, p, mover, under) : null;
        if (mover && node) {
          world.cmdGather(p.id, [mover.id], node.id);
          counts[over]--;
          counts[under]++;
        }
      }
    }
    for (const w of workers) {
      if (w.order.type !== 'idle') continue;
      const total = Math.max(1, workers.length);
      let best: ResType = 'food';
      let bestDef = -Infinity;
      for (const r of Object.keys(want) as ResType[]) {
        const deficit = want[r] - counts[r] / total;
        if (deficit > bestDef && world.nearestNode(w.x, w.y, r, 2200)) {
          bestDef = deficit;
          best = r;
        }
      }
      const node = this.safeNode(world, p, w, best);
      if (node) {
        world.cmdGather(p.id, [w.id], node.id);
        counts[best]++;
      }
    }
  }

  private safeNode(world: World, p: Player, w: Unit, r: ResType) {
    let best = null;
    let bd = Infinity;
    for (const n of world.nodes) {
      if (n.dead || n.rtype !== r) continue;
      const d = Math.hypot(n.x - w.x, n.y - w.y);
      // Avoid nodes near dangerous wildlife.
      let danger = false;
      world.spatial.query(n.x, n.y, 220, (o) => {
        if (o.owner === NATURE && !unitDef(o.type).passive) {
          danger = true;
          return true;
        }
        if (o.owner !== NATURE && o.owner !== p.id && unitDef(o.type).damage > 0 && o.type !== 'worker') {
          danger = true;
          return true;
        }
      });
      const score = d + (danger ? 3000 : 0);
      if (score < bd) {
        bd = score;
        best = n;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- construction

  private construct(world: World, p: Player, workers: Unit[], style: AIStyle) {
    const mineB = world.buildings.filter((b) => !b.dead && b.owner === p.id);
    const unfinished = mineB.filter((b) => !b.built);
    // Make sure unfinished chambers have builders.
    for (const b of unfinished) {
      const builders = workers.filter((w) => w.order.type === 'build' && w.order.targetId === b.id).length;
      if (builders < 2) {
        const w = this.pickWorker(workers, b.x, b.y);
        if (w) world.cmdAssistBuild(p.id, [w.id], b.id);
      }
    }
    if (unfinished.length >= (world.time > 600 ? 2 : 1)) return;
    let want: string | null = null;
    if (p.popCap - p.popUsed < 4 && p.popCap < 200) want = 'nursery';
    const farms = mineB.filter((b) => b.type === 'farm').length;
    if (!want && world.time > 240 && p.res.food < 150 && p.res.plant >= 160 && farms < 2 + Math.floor(world.time / 300)) want = 'farm';
    const order = BUILD_ORDERS[style];
    if (!want && this.s.buildIdx < order.length) want = order[this.s.buildIdx];
    if (!want) {
      const floating = p.res.food + p.res.plant;
      if (floating < 700) return;
      const extra = ['barracks', 'tower', 'nursery', 'farm', 'tower'];
      want = extra[Math.floor(world.time / 37) % extra.length];
    }
    // Expansion storage near remote resource fields.
    if (want === 'storage') {
      const spot = this.storageSpot(world, p);
      if (!spot) {
        this.s.buildIdx++;
        return;
      }
      if (!world.canAfford(p.id, world.scaledCost(p.id, BUILDINGS.storage.cost))) return;
      const w = this.pickWorker(workers, spot.x * TILE, spot.y * TILE);
      if (w && typeof world.cmdBuild(p.id, [w.id], 'storage', spot.x, spot.y) !== 'string') this.s.buildIdx++;
      return;
    }
    const def = BUILDINGS[want];
    if (world.missingReq(p.id, def.requires)) {
      if (this.s.buildIdx < order.length && order[this.s.buildIdx] === want) this.s.buildIdx++;
      return;
    }
    if (!world.canAfford(p.id, world.scaledCost(p.id, def.cost))) return;
    const spot = this.findSpot(world, p, want);
    if (!spot) return;
    const w = this.pickWorker(workers, spot.x * TILE, spot.y * TILE);
    if (!w) return;
    const res = world.cmdBuild(p.id, [w.id], want, spot.x, spot.y);
    if (typeof res !== 'string' && this.s.buildIdx < order.length && order[this.s.buildIdx] === want) this.s.buildIdx++;
  }

  private pickWorker(workers: Unit[], x: number, y: number): Unit | null {
    let best: Unit | null = null;
    let bd = Infinity;
    for (const w of workers) {
      if (w.order.type === 'build') continue;
      const d = Math.hypot(w.x - x, w.y - y) + (w.cargo > 0 ? 200 : 0);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    return best;
  }

  private findSpot(world: World, p: Player, type: string): { x: number; y: number } | null {
    const def = BUILDINGS[type];
    const hq = world.buildings.find((b) => !b.dead && b.owner === p.id && b.type === 'queen') ?? world.buildings.find((b) => !b.dead && b.owner === p.id);
    if (!hq) return null;
    const cx = Math.floor(hq.x / TILE), cy = Math.floor(hq.y / TILE);
    // Towers and tunnels face the map centre; others spread around the queen.
    const toward = type === 'tower' || type === 'tunnel' || type === 'watchtower';
    const ca = Math.atan2(world.map.center.y - cy, world.map.center.x - cx);
    for (let r = 4; r < 14; r++) {
      for (let k = 0; k < 16; k++) {
        const a = toward ? ca + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25 : world.rng.range(0, Math.PI * 2);
        const tx = Math.round(cx + Math.cos(a) * r - def.size / 2);
        const ty = Math.round(cy + Math.sin(a) * r - def.size / 2);
        if (world.placementError(p.id, type, tx, ty, false)) continue;
        // Keep a one-tile walkway around buildings.
        let ok = true;
        for (let y = ty - 1; y <= ty + def.size && ok; y++)
          for (let x = tx - 1; x <= tx + def.size; x++) {
            if (x >= tx && x < tx + def.size && y >= ty && y < ty + def.size) continue;
            if (world.map.occ[y * world.map.w + x] > 0) {
              ok = false;
              break;
            }
          }
        if (!ok) continue;
        return { x: tx, y: ty };
      }
    }
    return null;
  }

  private storageSpot(world: World, p: Player): { x: number; y: number } | null {
    const drops = world.buildings.filter((b) => !b.dead && b.owner === p.id && BUILDINGS[b.type].dropoff);
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (const n of world.nodes) {
      if (n.dead || n.amount < 300) continue;
      const near = Math.min(...drops.map((b) => Math.hypot(b.x - n.x, b.y - n.y)));
      if (near < 450) continue;
      const fromHome = Math.hypot(n.x - p.startX, n.y - p.startY);
      if (fromHome > 1400) continue;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const tx = Math.round(n.x / TILE + Math.cos(a) * 3 - 1);
        const ty = Math.round(n.y / TILE + Math.sin(a) * 3 - 1);
        if (!world.placementError(p.id, 'storage', tx, ty, false) && fromHome < bd) {
          bd = fromHome;
          best = { x: tx, y: ty };
          break;
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- research & training

  private research(world: World, p: Player, style: AIStyle) {
    const lab = world.buildings.find((b) => !b.dead && b.owner === p.id && b.type === 'research' && b.built && !b.research);
    if (!lab) return;
    for (const id of RESEARCH_ORDER[style]) {
      if (p.upgrades.includes(id)) continue;
      if (world.canAfford(p.id, world.scaledCost(p.id, RESEARCH[id].cost)) && p.res.food > 250) world.cmdResearch(p.id, lab.id, id);
      return;
    }
  }

  private train(world: World, p: Player, army: Unit[], style: AIStyle) {
    if (world.time < 90 && p.res.food < 300) return;
    const barracks = world.buildings.filter((b) => !b.dead && b.owner === p.id && b.built && b.type === 'barracks');
    const mix = ARMY_MIX[style];
    const bag: string[] = [];
    for (const [u, w] of mix) for (let i = 0; i < w; i++) bag.push(u === '$unique' ? FACTIONS[p.faction].unique.id : u);
    for (const b of barracks) {
      if (b.queue.length >= 2) continue;
      for (let tries = 0; tries < bag.length; tries++) {
        const type = bag[this.s.trainIdx % bag.length];
        this.s.trainIdx++;
        if (world.missingReq(p.id, unitDef(type).requires)) continue;
        if (world.cmdTrain(p.id, b.id, type) === null) break;
      }
    }
    // Medics.
    const medics = world.units.filter((u) => !u.dead && u.owner === p.id && u.type === 'medic').length;
    if (army.length > 8 && medics < army.length / 8) {
      const h = world.buildings.find((b) => !b.dead && b.owner === p.id && b.built && b.type === 'hatchery' && b.queue.length < 2);
      if (h) world.cmdTrain(p.id, h.id, 'medic');
    }
  }

  // ---------------------------------------------------------------- military

  private military(world: World, p: Player, army: Unit[], mine: Unit[], style: AIStyle) {
    const diff = DIFFICULTY[p.difficulty];
    const myB = world.buildings.filter((b) => !b.dead && b.owner === p.id);
    // Threat detection around the base.
    let tx = 0, ty = 0, tn = 0;
    for (const u of world.units) {
      if (u.dead || u.owner === p.id) continue;
      const ud = unitDef(u.type);
      if (ud.damage <= 0 || (u.owner === NATURE && ud.passive && u.targetId < 0) || u.type === 'worker') continue;
      for (const b of myB) {
        if (Math.hypot(b.x - u.x, b.y - u.y) < 520) {
          tx += u.x;
          ty += u.y;
          tn++;
          break;
        }
      }
    }
    const armyPop = army.reduce((s, u) => s + unitDef(u.type).pop, 0);
    const strength = army.reduce((s, u) => s + u.hp, 0);
    if (tn > 0) {
      tx /= tn;
      ty /= tn;
      const home = army.filter((u) => !this.s.attacking || Math.hypot(u.x - p.startX, u.y - p.startY) < 900);
      const ids = home.filter((u) => u.order.type !== 'attack').map((u) => u.id);
      if (ids.length) world.cmdMove(p.id, ids, tx, ty, 'attackMove');
      if (tn > 4 && this.s.attacking && strength < tn * 150) this.retreat(world, p, army);
      // Workers defend the queen in desperate moments.
      if (tn > 3 && armyPop < 4) {
        const ws = mine.filter((u) => u.type === 'worker' && Math.hypot(u.x - tx, u.y - ty) < 400).map((u) => u.id);
        world.cmdMove(p.id, ws, tx, ty, 'attackMove');
      }
      return;
    }
    const threshold = diff.wave * WAVE_SCALE[style] * (1 + world.time / 1800);
    if (!this.s.attacking) {
      // Regroup idle army near the base front.
      this.s.regroupT -= diff.think;
      if (this.s.regroupT <= 0) {
        this.s.regroupT = 15;
        const rx = p.startX + (world.map.center.x * TILE - p.startX) * 0.25;
        const ry = p.startY + (world.map.center.y * TILE - p.startY) * 0.25;
        const idle = army.filter((u) => u.order.type === 'idle' && Math.hypot(u.x - rx, u.y - ry) > 250).map((u) => u.id);
        if (idle.length) world.cmdMove(p.id, idle, rx, ry, 'attackMove');
        // Clear dangerous wildlife near the colony when strong enough.
        if (armyPop >= 10) {
          const beast = world.units.find((c) => !c.dead && c.owner === NATURE && !unitDef(c.type).passive && c.type !== 'centipede' && Math.hypot(c.x - p.startX, c.y - p.startY) < 900);
          const near = army.filter((u) => Math.hypot(u.x - rx, u.y - ry) < 350).map((u) => u.id);
          if (beast && near.length >= 8) world.cmdMove(p.id, near, beast.x, beast.y, 'attackMove');
        }
      }
      if (world.time >= this.s.nextAttackT && armyPop >= threshold) {
        const targets = world.players.filter((o) => o.alive && o.id !== p.id);
        if (!targets.length) return;
        // Prefer the closest rival; aggressive styles favour the human.
        targets.sort((a, b) => Math.hypot(a.startX - p.startX, a.startY - p.startY) - Math.hypot(b.startX - p.startX, b.startY - p.startY) - (a.id === 0 && style !== 'defensive' ? 300 : 0));
        this.s.targetPid = targets[0].id;
        this.s.attacking = true;
        this.s.waveStart = strength;
        world.events.push({ type: 'notice', owner: -2, x: p.startX, y: p.startY, subtype: 'aiAttack', text: `${p.name} is launching an attack!` });
        this.sendWave(world, p, army);
      }
      return;
    }
    // Attacking.
    const target = world.players[this.s.targetPid];
    if (!target?.alive) {
      this.s.attacking = false;
      this.s.nextAttackT = world.time + 30;
      return;
    }
    if (strength < this.s.waveStart * 0.33) {
      this.retreat(world, p, army);
      return;
    }
    const ab = FACTIONS[p.faction].ability;
    if (p.pher >= ab.cost && p.abilityCd <= 0 && army.length) {
      const fx = army.reduce((s, u) => s + u.x, 0) / army.length;
      const fy = army.reduce((s, u) => s + u.y, 0) / army.length;
      if (ab.id !== 'forage') world.cmdAbility(p.id, fx, fy);
    }
    const idle = army.filter((u) => u.order.type === 'idle').map((u) => u.id);
    if (idle.length) {
      const goal = this.attackGoal(world, target);
      world.cmdMove(p.id, idle, goal.x, goal.y, 'attackMove');
    }
  }

  private attackGoal(world: World, target: Player) {
    const q = world.get(target.queenId);
    const chamber = world.buildings.find((b) => !b.dead && b.owner === target.id && b.type === 'queen');
    if (chamber) return { x: chamber.x, y: chamber.y };
    if (q) return { x: q.x, y: q.y };
    const any = world.buildings.find((b) => !b.dead && b.owner === target.id);
    return any ? { x: any.x, y: any.y } : { x: target.startX, y: target.startY };
  }

  private sendWave(world: World, _p: Player, army: Unit[]) {
    const target = world.players[this.s.targetPid];
    const goal = this.attackGoal(world, target);
    world.cmdMove(this.s.pid, army.map((u) => u.id), goal.x, goal.y, 'attackMove');
  }

  private retreat(world: World, p: Player, army: Unit[]) {
    this.s.attacking = false;
    this.s.nextAttackT = world.time + 75;
    world.cmdMove(p.id, army.map((u) => u.id), p.startX + 60, p.startY + 120, 'move');
  }

  private scout(world: World, p: Player, mine: Unit[]) {
    const scout = mine.find((u) => u.type === 'scout' && u.order.type === 'idle');
    if (!scout) return;
    const others = world.players.filter((o) => o.id !== p.id);
    const pts = [...others.map((o) => ({ x: o.startX, y: o.startY })), { x: world.map.center.x * TILE, y: world.map.center.y * TILE }];
    const pt = pts[this.s.scoutIdx++ % pts.length];
    scout.order = makeOrder('move', pt.x + world.rng.range(-200, 200), pt.y + world.rng.range(-200, 200));
    scout.order.tol = 40;
  }
}
