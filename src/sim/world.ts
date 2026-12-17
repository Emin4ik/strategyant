// The World holds all simulation state and runs the fixed-step update.
import {
  BUILDINGS,
  DIFFICULTY,
  FACTIONS,
  PLAYER_COLORS,
  PLAYER_NAMES,
  RESEARCH,
  unitDef,
  type BuildingDef,
  type UnitDef,
} from './data';
import { MAP_SIZES, TILE, generateMap, isBlocked, type GameMap } from './map';
import { Pathfinder } from './path';
import { Rng } from './rng';
import { SpatialHash } from './spatial';
import {
  NATURE,
  RES_TYPES,
  makeOrder,
  type Building,
  type Cost,
  type Difficulty,
  type Entity,
  type GameConfig,
  type GameEvent,
  type NodeArt,
  type Order,
  type Projectile,
  type ResType,
  type ResourceNode,
  type Unit,
} from './types';

export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;
export const DAY_LENGTH = 300;
export const MAX_POP = 200;
export const SURVIVAL_WAVES = 12;

export interface Player {
  id: number;
  name: string;
  color: string;
  faction: string;
  ai: boolean;
  difficulty: Difficulty;
  alive: boolean;
  res: Record<ResType, number>;
  pher: number;
  popUsed: number;
  popCap: number;
  upgrades: string[];
  abilityCd: number;
  buffs: Record<string, number>;
  stats: { gathered: number; killed: number; lost: number; trained: number; built: number };
  queenId: number;
  startX: number;
  startY: number;
  hungry: boolean;
  lastAlertT: number;
  lastPopWarnT: number;
}

export interface Fog {
  vis: Uint8Array;
  explored: Uint8Array;
}

export interface AIHook {
  update(world: World): void;
  serialize(): unknown;
}

const START_RES = {
  low: { food: 200, plant: 100, protein: 0, water: 100 },
  standard: { food: 400, plant: 250, protein: 50, water: 200 },
  high: { food: 1000, plant: 800, protein: 300, water: 500 },
};

export class World {
  cfg: GameConfig;
  map: GameMap;
  pathfinder: Pathfinder;
  spatial: SpatialHash;
  rng: Rng;
  time = 0;
  tick = 0;
  players: Player[] = [];
  units: Unit[] = [];
  buildings: Building[] = [];
  nodes: ResourceNode[] = [];
  byId = new Map<number, Entity>();
  nextId = 1;
  projectiles: Projectile[] = [];
  events: GameEvent[] = [];
  fog: Fog[] = [];
  pathQueue: Unit[] = [];
  ai: AIHook[] = [];
  over = false;
  winner = -2;
  waspNest = { x: 0, y: 0 };
  waspTimer = 420;
  survival = { wave: 0, nextT: 60 };
  /** When true, fog is ignored for player 0 (sandbox/debug). */
  revealAll = false;
  private upkeepT = 0;
  private aphidT = 0;
  private fogT = 0;

  constructor(cfg: GameConfig, opts: { skipSpawn?: boolean } = {}) {
    this.cfg = cfg;
    this.rng = new Rng(cfg.seed ^ 0x9e3779b9);
    const size = MAP_SIZES[cfg.mapSize];
    const nStarts = cfg.mode === 'survival' ? 1 : cfg.players.length;
    const gen = generateMap(cfg.seed, size, Math.max(2, nStarts));
    this.map = gen.map;
    this.waspNest = gen.waspNest;
    this.pathfinder = new Pathfinder(this.map);
    this.spatial = new SpatialHash(this.map.w * TILE, this.map.h * TILE);
    for (let i = 0; i < 256; i++) this.projectiles.push(this.blankProjectile());
    cfg.players.forEach((ps, i) => {
      const start = this.map.starts[i % this.map.starts.length];
      this.players.push({
        id: i,
        name: ps.name ?? PLAYER_NAMES[i],
        color: PLAYER_COLORS[i],
        faction: ps.faction,
        ai: ps.ai,
        difficulty: ps.difficulty,
        alive: true,
        res: { ...START_RES[cfg.startRes] },
        pher: 0,
        popUsed: 0,
        popCap: 0,
        upgrades: [],
        abilityCd: 0,
        buffs: {},
        stats: { gathered: 0, killed: 0, lost: 0, trained: 0, built: 0 },
        queenId: -1,
        startX: (start.x + 0.5) * TILE,
        startY: (start.y + 0.5) * TILE,
        hungry: false,
        lastAlertT: -99,
        lastPopWarnT: -99,
      });
      this.fog.push({ vis: new Uint8Array(size * size), explored: new Uint8Array(size * size) });
      if (ps.ai) {
        const bonus = DIFFICULTY[ps.difficulty].bonus;
        for (const r of RES_TYPES) this.players[i].res[r] += bonus;
      }
    });
    if (opts.skipSpawn) return;
    for (const n of gen.nodes) this.spawnNode(n.rtype, n.art, n.x, n.y, n.amount);
    for (const c of gen.creatures) {
      if (cfg.mode === 'survival' && c.type !== 'aphid' && c.type !== 'beetle') continue;
      this.spawnUnit(NATURE, c.type, c.x, c.y);
    }
    for (const p of this.players) this.setupColony(p);
    this.updateFog(true);
  }

  // ---------------------------------------------------------------- setup

  private setupColony(p: Player) {
    const start = this.map.starts[p.id % this.map.starts.length];
    const q = this.placeBuilding(p.id, 'queen', start.x - 2, start.y - 2, true);
    const queen = this.spawnUnit(p.id, 'queen', q.x + 4, q.y + q.radius + 26);
    queen.homeX = queen.x;
    queen.homeY = queen.y;
    p.queenId = queen.id;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const w = this.spawnUnit(p.id, 'worker', q.x + Math.cos(a) * 90, q.y + Math.sin(a) * 90);
      const node = this.nearestNode(w.x, w.y, i < 3 ? 'food' : 'plant', 700);
      if (node) w.order = makeOrder('gather', node.x, node.y, node.id);
    }
    this.spawnUnit(p.id, 'soldier', q.x - 70, q.y + 80);
    this.spawnUnit(p.id, 'soldier', q.x + 70, q.y + 80);
    this.spawnUnit(p.id, 'scout', q.x, q.y - 90);
    this.recountPop();
  }

  private blankProjectile(): Projectile {
    return { active: false, x: 0, y: 0, targetId: -1, tx: 0, ty: 0, speed: 0, damage: 0, owner: 0, sourceId: -1, splash: 0, kind: 'acid' };
  }

  // ---------------------------------------------------------------- entity creation

  spawnUnit(owner: number, type: string, x: number, y: number): Unit {
    const def = unitDef(type);
    const p = owner >= 0 ? this.players[owner] : null;
    let maxHp = def.hp * (p ? FACTIONS[p.faction].mods.hp : 1);
    if (type === 'queen' && p?.upgrades.includes('queenHealth')) maxHp *= 1.5;
    const u: Unit = {
      kind: 'unit', id: this.nextId++, owner, type, x, y, vx: 0, vy: 0,
      angle: this.rng.range(0, Math.PI * 2), radius: def.radius, hp: maxHp, maxHp, dead: false,
      order: makeOrder('idle', x, y), queue: [], resume: null,
      path: null, pathIdx: 0, pathGoalX: 0, pathGoalY: 0, pathPending: false, repathT: 0,
      cd: 0, targetId: -1, cargoType: null, cargo: 0, lastNodeId: -1, gatherT: 0,
      kills: 0, vet: 0, anim: this.rng.range(0, 10), attackAnim: 0, stuckT: 0, slowT: 0, burnT: 0, burnDps: 0,
      lastHitBy: -1, lastHitT: -99, homeX: x, homeY: y, flying: !!def.flying, scanT: this.rng.range(0, 0.5),
    };
    if (!u.flying) this.unstick(u);
    this.units.push(u);
    this.byId.set(u.id, u);
    return u;
  }

  spawnNode(rtype: ResType, art: NodeArt, x: number, y: number, amount: number): ResourceNode {
    const n: ResourceNode = {
      kind: 'resource', id: this.nextId++, owner: NATURE, rtype, art, x, y, amount, max: amount,
      radius: amount > 1500 ? 26 : amount > 600 ? 18 : 13, dead: false, variant: Math.floor(this.rng.next() * 4),
    };
    this.nodes.push(n);
    this.byId.set(n.id, n);
    return n;
  }

  placeBuilding(owner: number, type: string, tx: number, ty: number, built: boolean): Building {
    const def = BUILDINGS[type];
    const p = this.players[owner];
    const maxHp = def.hp * FACTIONS[p.faction].mods.buildingHp;
    const s = def.size;
    const b: Building = {
      kind: 'building', id: this.nextId++, owner, type, tx, ty, size: s,
      x: (tx + s / 2) * TILE, y: (ty + s / 2) * TILE, radius: (s * TILE) / 2,
      hp: built ? maxHp : maxHp * 0.1, maxHp, dead: false, built, progress: built ? 1 : 0,
      queue: [], research: null, rallyX: 0, rallyY: 0, hasRally: false, cd: 0, seenBy: 1 << owner, lastHitT: -99,
    };
    b.rallyX = b.x;
    b.rallyY = b.y + b.radius + 30;
    this.setOcc(b, 1);
    this.buildings.push(b);
    this.byId.set(b.id, b);
    // Push units out of the footprint.
    for (const u of this.units) {
      if (u.dead || u.flying) continue;
      const tx2 = Math.floor(u.x / TILE), ty2 = Math.floor(u.y / TILE);
      if (tx2 >= tx && ty2 >= ty && tx2 < tx + s && ty2 < ty + s) this.unstick(u);
    }
    this.recountPop();
    return b;
  }

  private setOcc(b: Building, d: number) {
    for (let y = b.ty; y < b.ty + b.size; y++)
      for (let x = b.tx; x < b.tx + b.size; x++) {
        if (x < 0 || y < 0 || x >= this.map.w || y >= this.map.h) continue;
        const i = y * this.map.w + x;
        this.map.occ[i] = Math.max(0, this.map.occ[i] + d);
      }
  }

  /** Moves a unit to the nearest walkable tile if it is inside an obstacle. */
  unstick(u: Unit) {
    const tx = Math.floor(u.x / TILE), ty = Math.floor(u.y / TILE);
    if (!isBlocked(this.map, tx, ty)) return;
    const f = this.pathfinder.nearestFree(tx, ty, 16);
    if (f) {
      u.x = f[0] * TILE + TILE / 2 + this.rng.range(-6, 6);
      u.y = f[1] * TILE + TILE / 2 + this.rng.range(-6, 6);
    }
    u.path = null;
  }

  get(id: number): Entity | undefined {
    const e = this.byId.get(id);
    return e && !e.dead ? e : undefined;
  }

  // ---------------------------------------------------------------- stats

  faction(owner: number) {
    return owner >= 0 ? FACTIONS[this.players[owner].faction] : null;
  }

  hasUpgrade(owner: number, id: string): boolean {
    return owner >= 0 && this.players[owner].upgrades.includes(id);
  }

  buff(owner: number, id: string): boolean {
    return owner >= 0 && (this.players[owner].buffs[id] ?? 0) > 0;
  }

  isNight(): boolean {
    const t = (this.time % DAY_LENGTH) / DAY_LENGTH;
    return t > 0.62 && t < 0.95;
  }

  /** 0 = full day, 1 = deepest night. */
  nightFactor(): number {
    const t = (this.time % DAY_LENGTH) / DAY_LENGTH;
    if (t < 0.55 || t > 1) return 0;
    if (t < 0.65) return (t - 0.55) / 0.1;
    if (t < 0.9) return 1;
    return 1 - (t - 0.9) / 0.1;
  }

  speedOf(u: Unit): number {
    const def = unitDef(u.type);
    let s = def.speed;
    const f = this.faction(u.owner);
    if (f) s *= f.mods.speed;
    if (this.hasUpgrade(u.owner, 'swiftLegs')) s *= 1.15;
    if (this.buff(u.owner, 'march')) s *= 1.4;
    if (u.slowT > 0) s *= 0.45;
    if (u.cargo > 0) s *= 0.9;
    return s;
  }

  armorOf(e: Unit | Building): number {
    let a = e.kind === 'unit' ? unitDef(e.type).armor : BUILDINGS[e.type].armor;
    if (this.hasUpgrade(e.owner, 'exoskeleton') && e.kind === 'unit') a += 2;
    if (this.buff(e.owner, 'bulwark')) a += 6;
    return a;
  }

  visionOf(u: Unit): number {
    const def = unitDef(u.type);
    if (u.owner < 0) return def.vision;
    const night = this.nightFactor();
    const pen = this.hasUpgrade(u.owner, 'nightVision') ? 0 : 0.25 * night;
    return def.vision * (1 - pen);
  }

  cooldownOf(u: Unit): number {
    const def = unitDef(u.type);
    return def.cooldown / (this.buff(u.owner, 'rage') ? 1.45 : 1);
  }

  damageAgainst(u: Unit, target: Entity): number {
    const def = unitDef(u.type);
    let d = def.damage;
    const f = this.faction(u.owner);
    if (f) d *= f.mods.damage;
    if (def.ranged) {
      if (this.hasUpgrade(u.owner, 'venom')) d *= 1.3;
    } else if (this.hasUpgrade(u.owner, 'mandibles')) d *= 1.2;
    d *= 1 + 0.15 * u.vet;
    if (u.type === 'guard') {
      const q = this.get(this.players[u.owner]?.queenId ?? -1);
      if (q && Math.hypot(q.x - u.x, q.y - u.y) < 400) d *= 1.3;
    }
    if (def.bonus) {
      const tags = target.kind === 'unit' ? unitDef(target.type).tags : target.kind === 'building' ? ['building'] : [];
      for (const t of tags) if (def.bonus[t]) d *= def.bonus[t];
    }
    return d;
  }

  carryOf(owner: number): number {
    return 5 + (this.hasUpgrade(owner, 'carry') ? 3 : 0);
  }

  scaledCost(owner: number, cost: Cost): Cost {
    const m = FACTIONS[this.players[owner].faction].mods.cost;
    const out: Cost = {};
    for (const r of RES_TYPES) if (cost[r]) out[r] = Math.round(cost[r]! * m);
    return out;
  }

  unitCost(owner: number, type: string): Cost {
    const def = unitDef(type);
    let cost = this.scaledCost(owner, def.cost);
    if (FACTIONS[this.players[owner].faction].id === 'leafcutter' && !['worker', 'scout'].includes(type)) {
      const out: Cost = {};
      for (const r of RES_TYPES) if (cost[r]) out[r] = Math.round(cost[r]! * 1.15);
      cost = out;
    }
    return cost;
  }

  canAfford(owner: number, cost: Cost): boolean {
    const p = this.players[owner];
    return RES_TYPES.every((r) => (cost[r] ?? 0) <= p.res[r] + 1e-6);
  }

  pay(owner: number, cost: Cost) {
    const p = this.players[owner];
    for (const r of RES_TYPES) p.res[r] -= cost[r] ?? 0;
  }

  refund(owner: number, cost: Cost, frac = 1) {
    const p = this.players[owner];
    for (const r of RES_TYPES) p.res[r] += Math.floor((cost[r] ?? 0) * frac);
  }

  hasBuilt(owner: number, type: string): boolean {
    return this.buildings.some((b) => !b.dead && b.owner === owner && b.type === type && b.built);
  }

  /** Returns null if requirements are met, otherwise a human-readable reason. */
  missingReq(owner: number, reqs: string[] | undefined): string | null {
    if (!reqs) return null;
    for (const r of reqs) {
      if (r.startsWith('r:')) {
        const id = r.slice(2);
        if (!this.hasUpgrade(owner, id)) return `Requires research: ${RESEARCH[id].name}`;
      } else if (!this.hasBuilt(owner, r)) return `Requires ${BUILDINGS[r].name}`;
    }
    return null;
  }

  producibleUnits(b: Building): string[] {
    const def = BUILDINGS[b.type];
    if (!def.produces) return [];
    const f = FACTIONS[this.players[b.owner].faction];
    return def.produces.map((u) => (u === '$unique' ? f.unique.id : u));
  }

  // ---------------------------------------------------------------- queries

  isEnemy(a: number, b: number): boolean {
    if (a === b) return false;
    if (a === NATURE && b === NATURE) return false;
    return true;
  }

  nearestNode(x: number, y: number, rtype: ResType | null, maxDist: number): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bd = maxDist;
    for (const n of this.nodes) {
      if (n.dead || (rtype && n.rtype !== rtype)) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  nearestDropoff(owner: number, x: number, y: number): Building | null {
    let best: Building | null = null;
    let bd = Infinity;
    for (const b of this.buildings) {
      if (b.dead || b.owner !== owner || !b.built || !BUILDINGS[b.type].dropoff) continue;
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  isVisibleTo(pid: number, x: number, y: number): boolean {
    if (pid < 0) return true;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return false;
    return this.fog[pid].vis[ty * this.map.w + tx] === 1;
  }

  isExplored(pid: number, x: number, y: number): boolean {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return false;
    return this.fog[pid].explored[ty * this.map.w + tx] === 1;
  }

  /** Validity check for a building foundation. Returns null if OK, else reason. */
  placementError(owner: number, type: string, tx: number, ty: number, checkFog = true): string | null {
    const def = BUILDINGS[type];
    if (!def || !def.buildable) return 'Cannot build that';
    const s = def.size;
    for (let y = ty; y < ty + s; y++)
      for (let x = tx; x < tx + s; x++) if (isBlocked(this.map, x, y)) return 'Blocked ground';
    const cx = (tx + s / 2) * TILE, cy = (ty + s / 2) * TILE;
    if (checkFog && !this.isExplored(owner, cx, cy)) return 'Unexplored area';
    for (const n of this.nodes) if (!n.dead && Math.hypot(n.x - cx, n.y - cy) < n.radius + (s * TILE) / 2 + 6) return 'Too close to resources';
    let inTerritory = false;
    for (const b of this.buildings) {
      if (b.dead || b.owner !== owner) continue;
      if (Math.hypot(b.x - cx, b.y - cy) <= BUILDINGS[b.type].territory) {
        inTerritory = true;
        break;
      }
    }
    if (!inTerritory) return 'Outside colony territory';
    return null;
  }

  // ---------------------------------------------------------------- commands

  private ownUnits(owner: number, ids: number[]): Unit[] {
    const out: Unit[] = [];
    for (const id of ids) {
      const e = this.get(id);
      if (e && e.kind === 'unit' && e.owner === owner) out.push(e);
    }
    return out;
  }

  private issue(u: Unit, o: Order, queue: boolean) {
    if (queue && u.order.type !== 'idle' && u.order.type !== 'hold') {
      u.queue.push(o);
      return;
    }
    u.queue.length = 0;
    u.resume = null;
    u.order = o;
    u.targetId = -1;
    u.path = null;
    u.stuckT = 0;
  }

  cmdMove(owner: number, ids: number[], x: number, y: number, mode: 'move' | 'attackMove' = 'move', queue = false) {
    const us = this.ownUnits(owner, ids).filter((u) => u.type !== 'queen' || mode === 'move');
    if (!us.length) return;
    // Formation: grid of slots facing the move direction.
    let cx = 0, cy = 0;
    for (const u of us) {
      cx += u.x;
      cy += u.y;
    }
    cx /= us.length;
    cy /= us.length;
    const dirA = Math.atan2(y - cy, x - cx);
    const cols = Math.ceil(Math.sqrt(us.length));
    const spacing = 26;
    const sorted = [...us].sort((a, b) => unitDef(b.type).range - unitDef(a.type).range);
    const fwdX = Math.cos(dirA), fwdY = Math.sin(dirA), sideX = -fwdY, sideY = fwdX;
    sorted.forEach((u, i) => {
      const row = Math.floor(i / cols), col = i % cols;
      const off = (col - (cols - 1) / 2) * spacing;
      const back = -(row - Math.floor((us.length - 1) / cols) / 2) * spacing;
      let gx = x + sideX * off + fwdX * back;
      let gy = y + sideY * off + fwdY * back;
      if (us.length === 1) {
        gx = x;
        gy = y;
      }
      const o = makeOrder(mode, gx, gy);
      o.tol = 10;
      this.issue(u, o, queue);
    });
  }

  cmdPatrol(owner: number, ids: number[], x: number, y: number) {
    for (const u of this.ownUnits(owner, ids)) {
      const o = makeOrder('patrol', x, y);
      o.x2 = u.x;
      o.y2 = u.y;
      o.tol = 16;
      this.issue(u, o, false);
    }
  }

  cmdStop(owner: number, ids: number[]) {
    for (const u of this.ownUnits(owner, ids)) this.issue(u, makeOrder('idle', u.x, u.y), false);
  }

  cmdHold(owner: number, ids: number[]) {
    for (const u of this.ownUnits(owner, ids)) this.issue(u, makeOrder('hold', u.x, u.y), false);
  }

  cmdAttack(owner: number, ids: number[], targetId: number, queue = false) {
    const t = this.get(targetId);
    if (!t || t.kind === 'resource') return;
    for (const u of this.ownUnits(owner, ids)) {
      if (unitDef(u.type).damage <= 0) continue;
      this.issue(u, makeOrder('attack', t.x, t.y, targetId), queue);
    }
  }

  cmdGather(owner: number, ids: number[], nodeId: number, queue = false) {
    const n = this.get(nodeId);
    if (!n || n.kind !== 'resource') return;
    for (const u of this.ownUnits(owner, ids)) {
      if (!unitDef(u.type).gather) continue;
      this.issue(u, makeOrder('gather', n.x, n.y, nodeId), queue);
      u.lastNodeId = nodeId;
    }
  }

  cmdReturnCargo(owner: number, ids: number[]) {
    for (const u of this.ownUnits(owner, ids)) if (u.cargo > 0) this.issue(u, makeOrder('return', u.x, u.y), false);
  }

  cmdAssistBuild(owner: number, ids: number[], buildingId: number, queue = false) {
    const b = this.get(buildingId);
    if (!b || b.kind !== 'building' || b.owner !== owner) return;
    for (const u of this.ownUnits(owner, ids)) {
      if (!unitDef(u.type).build) continue;
      this.issue(u, makeOrder('build', b.x, b.y, b.id), queue);
    }
  }

  /** Place a foundation and send workers. Returns the building or an error string. */
  cmdBuild(owner: number, workerIds: number[], type: string, tx: number, ty: number, queue = false): Building | string {
    const def = BUILDINGS[type];
    const p = this.players[owner];
    if (!def || !p?.alive) return 'Invalid';
    const req = this.missingReq(owner, def.requires);
    if (req) return req;
    const err = this.placementError(owner, type, tx, ty, !p.ai);
    if (err) return err;
    const cost = this.scaledCost(owner, def.cost);
    if (!this.canAfford(owner, cost)) return 'Not enough resources';
    this.pay(owner, cost);
    const b = this.placeBuilding(owner, type, tx, ty, false);
    this.cmdAssistBuild(owner, workerIds, b.id, queue);
    return b;
  }

  cmdCancelBuilding(owner: number, buildingId: number) {
    const b = this.get(buildingId);
    if (!b || b.kind !== 'building' || b.owner !== owner || b.built) return;
    this.refund(owner, this.scaledCost(owner, BUILDINGS[b.type].cost), 0.75);
    this.destroyBuilding(b, -1, false);
  }

  cmdTrain(owner: number, buildingId: number, type: string): string | null {
    const b = this.get(buildingId);
    if (!b || b.kind !== 'building' || b.owner !== owner || !b.built) return 'Invalid';
    if (!this.producibleUnits(b).includes(type)) return 'Cannot train here';
    if (b.queue.length >= 6) return 'Queue full';
    const req = this.missingReq(owner, unitDef(type).requires);
    if (req) return req;
    const cost = this.unitCost(owner, type);
    if (!this.canAfford(owner, cost)) return 'Not enough resources';
    this.pay(owner, cost);
    const f = FACTIONS[this.players[owner].faction];
    let total = unitDef(type).buildTime * f.mods.train;
    if (this.hasUpgrade(owner, 'eggs')) total *= 0.75;
    b.queue.push({ unit: type, t: 0, total });
    return null;
  }

  cmdCancelTrain(owner: number, buildingId: number, index: number) {
    const b = this.get(buildingId);
    if (!b || b.kind !== 'building' || b.owner !== owner) return;
    const item = b.queue[index];
    if (!item) return;
    b.queue.splice(index, 1);
    this.refund(owner, this.unitCost(owner, item.unit));
  }

  cmdResearch(owner: number, buildingId: number, id: string): string | null {
    const b = this.get(buildingId);
    const def = RESEARCH[id];
    if (!b || b.kind !== 'building' || b.owner !== owner || !b.built || !BUILDINGS[b.type].research || !def) return 'Invalid';
    if (b.research) return 'Already researching';
    if (this.hasUpgrade(owner, id)) return 'Already researched';
    if (this.buildings.some((o) => !o.dead && o.owner === owner && o.research?.id === id)) return 'Already in progress';
    const cost = this.scaledCost(owner, def.cost);
    if (!this.canAfford(owner, cost)) return 'Not enough resources';
    this.pay(owner, cost);
    b.research = { id, t: 0, total: def.time };
    return null;
  }

  cmdCancelResearch(owner: number, buildingId: number) {
    const b = this.get(buildingId);
    if (!b || b.kind !== 'building' || b.owner !== owner || !b.research) return;
    this.refund(owner, this.scaledCost(owner, RESEARCH[b.research.id].cost));
    b.research = null;
  }

  cmdRally(owner: number, buildingIds: number[], x: number, y: number) {
    for (const id of buildingIds) {
      const b = this.get(id);
      if (!b || b.kind !== 'building' || b.owner !== owner) continue;
      b.rallyX = x;
      b.rallyY = y;
      b.hasRally = true;
    }
  }

  cmdAbility(owner: number, x: number, y: number): string | null {
    const p = this.players[owner];
    const ab = FACTIONS[p.faction].ability;
    if (p.abilityCd > 0) return 'Ability recharging';
    if (p.pher < ab.cost) return 'Not enough pheromones';
    p.pher -= ab.cost;
    p.abilityCd = ab.cooldown;
    if (ab.duration > 0) p.buffs[ab.id] = ab.duration;
    if (ab.id === 'bloom') p.res.food += 200;
    if (ab.id === 'snare') {
      this.spatial.query(x, y, 180, (u) => {
        if (this.isEnemy(owner, u.owner)) u.slowT = Math.max(u.slowT, ab.duration);
      });
    }
    this.events.push({ type: 'ability', owner, x, y, subtype: ab.id, text: ab.name });
    return null;
  }

  /** Context-sensitive right click. */
  cmdSmart(owner: number, ids: number[], x: number, y: number, targetId: number, queue = false) {
    const t = targetId >= 0 ? this.get(targetId) : undefined;
    const us = this.ownUnits(owner, ids);
    if (!us.length) return;
    if (t && t.kind === 'resource') {
      const gatherers = us.filter((u) => unitDef(u.type).gather).map((u) => u.id);
      const others = us.filter((u) => !unitDef(u.type).gather).map((u) => u.id);
      this.cmdGather(owner, gatherers, t.id, queue);
      if (others.length) this.cmdMove(owner, others, x, y, 'move', queue);
      return;
    }
    if (t && (t.kind === 'unit' || t.kind === 'building')) {
      if (this.isEnemy(owner, t.owner)) {
        const fighters = us.filter((u) => unitDef(u.type).damage > 0).map((u) => u.id);
        this.cmdAttack(owner, fighters, t.id, queue);
        const rest = us.filter((u) => unitDef(u.type).damage <= 0).map((u) => u.id);
        if (rest.length) this.cmdMove(owner, rest, x, y, 'move', queue);
        return;
      }
      if (t.kind === 'building' && t.owner === owner) {
        const builders = us.filter((u) => unitDef(u.type).build);
        if (!t.built || t.hp < t.maxHp) {
          this.cmdAssistBuild(owner, builders.map((u) => u.id), t.id, queue);
          const rest = us.filter((u) => !unitDef(u.type).build).map((u) => u.id);
          if (rest.length) this.cmdMove(owner, rest, x, y, 'move', queue);
          return;
        }
        if (BUILDINGS[t.type].dropoff) {
          const carriers = us.filter((u) => u.cargo > 0);
          for (const c of carriers) this.issue(c, makeOrder('return', t.x, t.y, t.id), queue);
          const rest = us.filter((u) => u.cargo <= 0).map((u) => u.id);
          if (rest.length) this.cmdMove(owner, rest, x, y, 'move', queue);
          return;
        }
      }
    }
    this.cmdMove(owner, us.map((u) => u.id), x, y, 'move', queue);
  }

  // ---------------------------------------------------------------- update

  update() {
    if (this.over) return;
    const dt = DT;
    this.time += dt;
    this.tick++;
    this.spatial.rebuild(this.units);
    this.processPaths();
    for (const p of this.players) this.updatePlayer(p, dt);
    for (const ai of this.ai) ai.update(this);
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.dead) this.updateUnit(u, dt);
    }
    this.separate();
    for (const b of this.buildings) if (!b.dead) this.updateBuilding(b, dt);
    this.updateProjectiles(dt);
    this.updateWildlife(dt);
    this.fogT -= dt;
    if (this.fogT <= 0) {
      this.fogT = 0.25;
      this.updateFog(false);
    }
    if (this.tick % 10 === 0) {
      this.cleanup();
      this.recountPop();
      this.checkVictory();
    }
  }

  private updatePlayer(p: Player, dt: number) {
    if (!p.alive) return;
    if (p.abilityCd > 0) p.abilityCd -= dt;
    for (const k of Object.keys(p.buffs)) {
      p.buffs[k] -= dt;
      if (p.buffs[k] <= 0) delete p.buffs[k];
    }
    if (p.id === 0) this.upkeepT += dt;
    if (p.id === 0 && this.upkeepT >= 10) {
      this.upkeepT = 0;
      for (const pl of this.players) {
        if (!pl.alive) continue;
        const up = FACTIONS[pl.faction].mods.upkeep;
        pl.res.food -= pl.popUsed * 0.12 * up;
        pl.res.water -= pl.popUsed * 0.18 * up;
        const wasHungry = pl.hungry;
        pl.hungry = pl.res.food < 0 || pl.res.water < 0;
        if (pl.res.food < 0) pl.res.food = 0;
        if (pl.res.water < 0) pl.res.water = 0;
        if (pl.hungry && !wasHungry)
          this.events.push({ type: 'notice', owner: pl.id, x: pl.startX, y: pl.startY, text: 'The colony is starving or thirsty! Gather food and water.' });
      }
    }
  }

  private processPaths() {
    let budget = 60;
    while (budget-- > 0 && this.pathQueue.length) {
      const u = this.pathQueue.shift()!;
      u.pathPending = false;
      if (u.dead) continue;
      u.path = this.pathfinder.find(u.x, u.y, u.pathGoalX, u.pathGoalY);
      u.pathIdx = 0;
      if (!u.path) u.path = [];
    }
  }

  private setGoal(u: Unit, x: number, y: number) {
    if (u.flying) {
      u.path = [x, y];
      u.pathIdx = 0;
      u.pathGoalX = x;
      u.pathGoalY = y;
      return;
    }
    const moved = Math.hypot(u.pathGoalX - x, u.pathGoalY - y);
    if (u.path && moved < 20) return;
    if (u.pathPending) {
      u.pathGoalX = x;
      u.pathGoalY = y;
      return;
    }
    // Short straight hops skip A*.
    if (Math.hypot(x - u.x, y - u.y) < 90 && this.pathfinder.lineOfSight(u.x, u.y, x, y)) {
      u.path = [x, y];
      u.pathIdx = 0;
      u.pathGoalX = x;
      u.pathGoalY = y;
      return;
    }
    u.pathGoalX = x;
    u.pathGoalY = y;
    u.path = null;
    u.pathPending = true;
    this.pathQueue.push(u);
  }

  /** Steer along the current path toward (x, y). Returns true when arrived. */
  private moveTo(u: Unit, x: number, y: number, tol: number, dt: number): boolean {
    const d = Math.hypot(x - u.x, y - u.y);
    if (d <= tol) {
      u.vx *= 0.5;
      u.vy *= 0.5;
      u.path = null;
      u.stuckT = 0;
      return true;
    }
    this.setGoal(u, x, y);
    if (!u.path) return false;
    let wx: number, wy: number;
    if (u.pathIdx >= u.path.length) {
      // Path exhausted: finish the last stretch in a straight line, or repath if far.
      if (d > 90) {
        u.path = null;
        u.pathGoalX = -9999;
        this.setGoal(u, x, y);
        return false;
      }
      wx = x;
      wy = y;
    } else {
      wx = u.path[u.pathIdx];
      wy = u.path[u.pathIdx + 1];
    }
    let wd = Math.hypot(wx - u.x, wy - u.y);
    if (u.pathIdx < u.path.length && wd < 10) {
      u.pathIdx += 2;
      if (u.pathIdx >= u.path.length) {
        wx = x;
        wy = y;
        wd = d;
      } else {
        wx = u.path[u.pathIdx];
        wy = u.path[u.pathIdx + 1];
        wd = Math.hypot(wx - u.x, wy - u.y);
      }
    }
    const sp = this.speedOf(u);
    const step = Math.min(sp, Math.max(20, (wd / dt) * 0.9));
    const tvx = ((wx - u.x) / (wd || 1)) * step, tvy = ((wy - u.y) / (wd || 1)) * step;
    u.vx += (tvx - u.vx) * Math.min(1, dt * 12);
    u.vy += (tvy - u.vy) * Math.min(1, dt * 12);
    const bx = u.x, by = u.y;
    this.integrate(u, dt);
    // Stuck detection based on actual displacement.
    const moved = Math.hypot(u.x - bx, u.y - by);
    if (moved < sp * dt * 0.25) {
      u.stuckT += dt;
      if (u.stuckT > 1.0) {
        u.stuckT = 0;
        if (d < tol + 30) return true;
        u.path = null;
        u.pathGoalX = -9999;
        this.unstick(u);
        // Nudge sideways to break symmetric jams.
        u.vx += Math.cos(u.id + this.time) * 40;
        u.vy += Math.sin(u.id + this.time) * 40;
      }
    } else u.stuckT = Math.max(0, u.stuckT - dt * 0.5);
    return false;
  }

  /** Distance between a unit's edge and an entity's edge (buildings use their footprint). */
  edgeDist(u: Unit, e: Entity): number {
    if (e.kind === 'building') {
      const h = (e.size * TILE) / 2;
      const dx = Math.max(0, Math.abs(u.x - e.x) - h);
      const dy = Math.max(0, Math.abs(u.y - e.y) - h);
      return Math.hypot(dx, dy) - u.radius;
    }
    return Math.hypot(e.x - u.x, e.y - u.y) - e.radius - u.radius;
  }

  /** A walkable point just outside an entity, on the side facing the unit. */
  approachPoint(u: Unit, e: Entity, gap = 3): { x: number; y: number } {
    if (e.kind === 'building') {
      const h = (e.size * TILE) / 2 + u.radius + gap;
      let px = Math.max(e.x - h, Math.min(e.x + h, u.x));
      let py = Math.max(e.y - h, Math.min(e.y + h, u.y));
      if (Math.abs(px - e.x) < h && Math.abs(py - e.y) < h) {
        // Unit is inside the expanded box: push to the nearest side.
        const dl = px - (e.x - h), dr = e.x + h - px, dt2 = py - (e.y - h), db = e.y + h - py;
        const m = Math.min(dl, dr, dt2, db);
        if (m === dl) px = e.x - h;
        else if (m === dr) px = e.x + h;
        else if (m === dt2) py = e.y - h;
        else py = e.y + h;
      }
      return { x: px, y: py };
    }
    const a = Math.atan2(u.y - e.y, u.x - e.x);
    const r = e.radius + u.radius + gap;
    return { x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r };
  }

  private integrate(u: Unit, dt: number) {
    const nx = u.x + u.vx * dt, ny = u.y + u.vy * dt;
    if (u.flying) {
      u.x = Math.max(8, Math.min(this.map.w * TILE - 8, nx));
      u.y = Math.max(8, Math.min(this.map.h * TILE - 8, ny));
    } else {
      if (!isBlocked(this.map, Math.floor(nx / TILE), Math.floor(u.y / TILE))) u.x = nx;
      else u.vx = 0;
      if (!isBlocked(this.map, Math.floor(u.x / TILE), Math.floor(ny / TILE))) u.y = ny;
      else u.vy = 0;
    }
    const sp = Math.hypot(u.vx, u.vy);
    if (sp > 5) {
      const ta = Math.atan2(u.vy, u.vx);
      let da = ta - u.angle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      u.angle += da * Math.min(1, dt * 10);
      u.anim += dt * sp * 0.12;
    }
  }

  private face(u: Unit, x: number, y: number, dt: number) {
    const ta = Math.atan2(y - u.y, x - u.x);
    let da = ta - u.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    u.angle += da * Math.min(1, dt * 12);
  }

  private separate() {
    for (const u of this.units) {
      if (u.dead || u.flying) continue;
      const def = unitDef(u.type);
      if (def.stationary) continue;
      this.spatial.query(u.x, u.y, u.radius + 28, (o) => {
        if (o === u || o.flying || o.dead) return;
        const dx = u.x - o.x, dy = u.y - o.y;
        const min = (u.radius + o.radius) * 0.85;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) return;
        const d = Math.sqrt(d2) || 0.01;
        const push = (min - d) * 0.25;
        const nx = d > 0.02 ? dx / d : Math.cos(u.id), ny = d > 0.02 ? dy / d : Math.sin(u.id);
        const ux = u.x + nx * push, uy = u.y + ny * push;
        if (!isBlocked(this.map, Math.floor(ux / TILE), Math.floor(uy / TILE))) {
          u.x = ux;
          u.y = uy;
        }
      });
    }
  }

  private nextOrder(u: Unit) {
    const nxt = u.queue.shift();
    u.order = nxt ?? makeOrder('idle', u.x, u.y);
    u.targetId = -1;
    u.path = null;
  }

  /** Find the best hostile target within radius. */
  findTarget(u: Unit, radius: number): Unit | Building | null {
    let best: Unit | Building | null = null;
    let bestScore = Infinity;
    const isNature = u.owner === NATURE;
    const def = unitDef(u.type);
    this.spatial.query(u.x, u.y, radius, (o) => {
      if (!this.isEnemy(u.owner, o.owner)) return;
      if (o.owner === NATURE) {
        const od = unitDef(o.type);
        if (od.passive && o.targetId < 0) return;
        if (o.type === 'aphid') return;
      }
      if (o.flying && !def.ranged && !u.flying && u.owner !== NATURE && def.range < 20) {
        // Melee ground ants can still bite low-flying wasps, just less eagerly.
      }
      if (u.owner >= 0 && !this.isVisibleTo(u.owner, o.x, o.y)) return;
      const d = Math.hypot(o.x - u.x, o.y - u.y);
      const threat = unitDef(o.type).damage > 0 ? 0 : 120;
      const score = d + threat;
      if (score < bestScore) {
        bestScore = score;
        best = o;
      }
    });
    if (best || isNature) {
      if (isNature && def.id !== 'wasp' && def.id !== 'centipede' && !(u.targetId >= 0)) return best;
      if (best) return best;
    }
    // Buildings.
    for (const b of this.buildings) {
      if (b.dead || !this.isEnemy(u.owner, b.owner)) continue;
      const d = Math.hypot(b.x - u.x, b.y - u.y) - b.radius;
      if (d > radius) continue;
      if (u.owner >= 0 && !this.isVisibleTo(u.owner, b.x, b.y)) continue;
      const score = d + 200;
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
    return best;
  }

  private inRange(u: Unit, t: Entity): boolean {
    return this.edgeDist(u, t) <= unitDef(u.type).range + 4;
  }

  /** Engage target: chase and attack. Returns false if target invalid. */
  private engage(u: Unit, t: Unit | Building, dt: number, canMove: boolean): boolean {
    if (t.dead) return false;
    if (this.inRange(u, t)) {
      u.vx *= 0.6;
      u.vy *= 0.6;
      u.path = null;
      this.face(u, t.x, t.y, dt);
      if (u.cd <= 0) this.attack(u, t);
      return true;
    }
    if (!canMove) return true;
    // Repath toward moving targets occasionally.
    u.repathT -= dt;
    if (u.repathT <= 0) {
      u.repathT = 0.6;
      u.pathGoalX = -9999;
    }
    if (t.kind === 'building') {
      const ap = this.approachPoint(u, t, 2);
      this.moveTo(u, ap.x, ap.y, 3, dt);
    } else this.moveTo(u, t.x, t.y, t.radius + u.radius + unitDef(u.type).range * 0.7, dt);
    return true;
  }

  private attack(u: Unit, t: Unit | Building) {
    const def = unitDef(u.type);
    u.cd = this.cooldownOf(u);
    u.attackAnim = 0.3;
    const dmg = this.damageAgainst(u, t);
    if (def.ranged) {
      const p = this.projectiles.find((q) => !q.active) ?? this.blankProjectile();
      if (!this.projectiles.includes(p)) this.projectiles.push(p);
      Object.assign(p, {
        active: true, x: u.x + Math.cos(u.angle) * u.radius, y: u.y + Math.sin(u.angle) * u.radius,
        targetId: t.id, tx: t.x, ty: t.y, speed: def.projectileSpeed ?? 300, damage: dmg, owner: u.owner,
        sourceId: u.id, splash: def.splash ?? 0, kind: u.type === 'archer' ? 'silk' : 'acid',
      });
    } else {
      this.damage(t, dmg, u);
      if (def.splash) {
        this.spatial.query(t.x, t.y, def.splash, (o) => {
          if (o !== t && this.isEnemy(u.owner, o.owner)) this.damage(o, dmg * 0.5, u);
        });
      }
      if (def.burn && t.kind === 'unit') {
        t.burnT = 4;
        t.burnDps = def.burn;
      }
    }
  }

  damage(t: Unit | Building, amount: number, src: Unit | null, srcOwner = src ? src.owner : NATURE, ranged = false) {
    if (t.dead) return;
    let a = Math.max(1, amount - this.armorOf(t));
    if (t.kind === 'unit' && ranged && unitDef(t.type).tags.includes('shield')) a *= 0.5;
    t.hp -= a;
    t.lastHitT = this.time;
    if (t.kind === 'unit') {
      t.lastHitBy = src ? src.id : -1;
      this.events.push({ type: 'hit', owner: t.owner, x: t.x, y: t.y });
      // Retaliation.
      if (src && !src.dead && this.isEnemy(t.owner, src.owner)) {
        const td = unitDef(t.type);
        if (t.owner === NATURE) {
          if (t.targetId < 0 && td.damage > 0) t.targetId = src.id;
        } else if (td.damage > 0 && (t.order.type === 'idle' || (t.order.type === 'gather' && !td.gather))) {
          t.resume = { ...t.order };
          t.order = makeOrder('attack', src.x, src.y, src.id);
        } else if (td.gather && (t.order.type === 'gather' || t.order.type === 'return' || t.order.type === 'idle') && src.type !== 'worker') {
          // Workers flee toward the nearest drop-off.
          const home = this.nearestDropoff(t.owner, t.x, t.y);
          if (home && Math.hypot(home.x - t.x, home.y - t.y) > 120) {
            t.resume = { ...t.order };
            t.order = makeOrder('move', home.x + this.rng.range(-40, 40), home.y + home.radius + 20);
            t.path = null;
          }
        }
      }
    }
    if (t.owner >= 0) {
      const p = this.players[t.owner];
      if (this.time - p.lastAlertT > 12) {
        p.lastAlertT = this.time;
        this.events.push({ type: 'underAttack', owner: t.owner, x: t.x, y: t.y, text: t.kind === 'building' ? 'Our chambers are under attack!' : 'Our ants are under attack!' });
      }
    }
    if (t.hp <= 0) {
      if (t.kind === 'unit') this.killUnit(t, srcOwner, src);
      else this.destroyBuilding(t, srcOwner, true);
    }
  }

  private killUnit(u: Unit, killerOwner: number, src: Unit | null) {
    if (u.dead) return;
    u.dead = true;
    u.hp = 0;
    const def = unitDef(u.type);
    this.events.push({ type: 'death', owner: u.owner, x: u.x, y: u.y, subtype: u.type });
    if (u.owner >= 0) this.players[u.owner].stats.lost++;
    if (killerOwner >= 0 && killerOwner !== u.owner) this.players[killerOwner].stats.killed++;
    if (src && !src.dead) {
      src.kills++;
      const nv = src.kills >= 8 ? 3 : src.kills >= 5 ? 2 : src.kills >= 2 ? 1 : 0;
      if (nv > src.vet) {
        const ratio = 1 + 0.1 * (nv - src.vet);
        src.maxHp *= ratio;
        src.hp = Math.min(src.maxHp, src.hp * ratio + 10);
        src.vet = nv;
      }
    }
    if (def.loot) this.spawnNode('protein', 'carcass', u.x, u.y, def.loot);
    else if (u.owner >= 0 && def.pop >= 2) this.spawnNode('protein', 'carcass', u.x, u.y, 25 * def.pop);
    if (u.type === 'queen' && u.owner >= 0) this.eliminate(u.owner, killerOwner);
  }

  private destroyBuilding(b: Building, killerOwner: number, violent: boolean) {
    if (b.dead) return;
    b.dead = true;
    this.setOcc(b, -1);
    if (violent) {
      this.events.push({ type: 'death', owner: b.owner, x: b.x, y: b.y, subtype: 'building' });
      if (killerOwner >= 0 && killerOwner !== b.owner) this.players[killerOwner].stats.killed++;
    }
    for (const item of b.queue) this.refund(b.owner, this.unitCost(b.owner, item.unit), 0.5);
    b.queue = [];
    // Destroying the Queen's Chamber exposes the queen: she loses heart and half her health.
    if (b.type === 'queen' && b.owner >= 0) {
      const q = this.get(this.players[b.owner].queenId);
      if (q && q.kind === 'unit') q.hp = Math.min(q.hp, q.maxHp * 0.5);
      this.events.push({ type: 'notice', owner: b.owner, x: b.x, y: b.y, text: "The Queen's Chamber has fallen!" });
    }
    this.recountPop();
  }

  private eliminate(pid: number, killer: number) {
    const p = this.players[pid];
    if (!p.alive) return;
    p.alive = false;
    this.events.push({ type: 'notice', owner: -2, x: p.startX, y: p.startY, text: `${p.name}'s queen has fallen. The colony collapses!` });
    for (const u of this.units) if (!u.dead && u.owner === pid) this.killUnit(u, killer, null);
    for (const b of this.buildings) if (!b.dead && b.owner === pid) this.destroyBuilding(b, killer, true);
  }

  private updateUnit(u: Unit, dt: number) {
    const def = unitDef(u.type);
    if (u.cd > 0) u.cd -= dt;
    if (u.attackAnim > 0) u.attackAnim -= dt;
    if (u.slowT > 0) u.slowT -= dt;
    if (u.burnT > 0) {
      u.burnT -= dt;
      this.damage(u, u.burnDps * dt + this.armorOf(u), null, NATURE);
      if (u.dead) return;
    }
    // Regeneration out of combat.
    if (this.time - u.lastHitT > 6 && u.hp < u.maxHp && !(u.owner >= 0 && this.players[u.owner].hungry)) {
      let regen = 0.4;
      if (u.type === 'queen') regen = this.hasUpgrade(u.owner, 'queenHealth') ? 5 : 2.5;
      if (u.owner === NATURE) regen = 2;
      u.hp = Math.min(u.maxHp, u.hp + regen * dt);
    }
    if (u.owner === NATURE) {
      this.updateCreature(u, def, dt);
      return;
    }
    if (def.heal) this.medicTick(u, def, dt);
    const o = u.order;
    switch (o.type) {
      case 'idle':
      case 'hold': {
        u.vx *= 0.8;
        u.vy *= 0.8;
        if (def.damage <= 0) break;
        u.scanT -= dt;
        if (u.targetId >= 0) {
          const t = this.get(u.targetId);
          if (t && t.kind !== 'resource' && (o.type === 'hold' ? this.inRange(u, t) : Math.hypot(t.x - u.x, t.y - u.y) < this.visionOf(u) * 1.3)) {
            this.engage(u, t, dt, o.type === 'idle');
            break;
          }
          u.targetId = -1;
          if (o.type === 'idle' && Math.hypot(o.x - u.x, o.y - u.y) > 30) {
            // Return to post after chasing.
            this.moveTo(u, o.x, o.y, 12, dt);
          }
        } else if (o.type === 'idle' && Math.hypot(o.x - u.x, o.y - u.y) > 40 && !def.gather) {
          this.moveTo(u, o.x, o.y, 12, dt);
        }
        if (u.scanT <= 0) {
          u.scanT = 0.4;
          const r = o.type === 'hold' ? def.range + u.radius + 30 : def.gather ? 0 : this.visionOf(u) * 0.85;
          if (r > 0) {
            const t = this.findTarget(u, r);
            if (t) u.targetId = t.id;
          }
        }
        if (u.type === 'queen') {
          const d = Math.hypot(u.homeX - u.x, u.homeY - u.y);
          if (d > 260 && u.targetId < 0) this.moveTo(u, u.homeX, u.homeY, 20, dt);
        }
        break;
      }
      case 'move': {
        if (this.moveTo(u, o.x, o.y, o.tol, dt)) {
          if (u.resume) {
            u.order = u.resume;
            u.resume = null;
            u.path = null;
          } else this.nextOrder(u);
        }
        break;
      }
      case 'attackMove':
      case 'patrol': {
        u.scanT -= dt;
        if (u.targetId >= 0) {
          const t = this.get(u.targetId);
          if (t && t.kind !== 'resource' && Math.hypot(t.x - u.x, t.y - u.y) < this.visionOf(u) * 1.4) {
            this.engage(u, t, dt, true);
            break;
          }
          u.targetId = -1;
          u.path = null;
        }
        if (u.scanT <= 0 && def.damage > 0) {
          u.scanT = 0.35;
          const t = this.findTarget(u, this.visionOf(u) * 0.9);
          if (t) {
            u.targetId = t.id;
            break;
          }
        }
        if (this.moveTo(u, o.x, o.y, o.tol, dt)) {
          if (o.type === 'patrol') {
            const nx = o.x2, ny = o.y2;
            o.x2 = o.x;
            o.y2 = o.y;
            o.x = nx;
            o.y = ny;
            u.path = null;
          } else this.nextOrder(u);
        }
        break;
      }
      case 'attack': {
        const t = this.get(o.targetId);
        if (!t || t.kind === 'resource' || (t.owner >= 0 && !this.isVisibleTo(u.owner, t.x, t.y) && u.owner >= 0 && t.kind === 'unit')) {
          if (u.resume) {
            u.order = u.resume;
            u.resume = null;
            u.path = null;
          } else this.nextOrder(u);
          break;
        }
        this.engage(u, t, dt, true);
        break;
      }
      case 'gather':
        this.gatherTick(u, dt);
        break;
      case 'return':
        this.returnTick(u, dt);
        break;
      case 'build':
        this.buildTick(u, dt);
        break;
    }
  }

  private medicTick(u: Unit, def: UnitDef, dt: number) {
    u.scanT -= dt;
    if (u.scanT <= 0 && (u.order.type === 'idle' || u.order.type === 'hold' || u.order.type === 'attackMove')) {
      u.scanT = 0.5;
      let best: Unit | null = null;
      let worst = 0.98;
      this.spatial.query(u.x, u.y, this.visionOf(u), (o) => {
        if (o.owner !== u.owner || o === u) return;
        const r = o.hp / o.maxHp;
        if (r < worst) {
          worst = r;
          best = o;
        }
      });
      u.targetId = best ? (best as Unit).id : -1;
    }
    if (u.targetId >= 0 && (u.order.type === 'idle' || u.order.type === 'hold' || u.order.type === 'attackMove')) {
      const t = this.get(u.targetId);
      if (!t || t.kind !== 'unit' || t.hp >= t.maxHp) {
        u.targetId = -1;
        return;
      }
      const d = Math.hypot(t.x - u.x, t.y - u.y);
      if (d <= def.range) {
        t.hp = Math.min(t.maxHp, t.hp + (def.heal ?? 0) * dt);
        u.attackAnim = 0.2;
        this.face(u, t.x, t.y, dt);
      } else if (u.order.type !== 'hold') this.moveTo(u, t.x, t.y, def.range * 0.7, dt);
    }
  }

  private gatherTick(u: Unit, dt: number) {
    const o = u.order;
    let n = this.get(o.targetId) as ResourceNode | undefined;
    if (!n || n.kind !== 'resource') {
      const last = this.byId.get(o.targetId) as ResourceNode | undefined;
      const rt = last?.kind === 'resource' ? last.rtype : u.cargoType;
      n = rt ? this.nearestNode(u.x, u.y, rt, 700) ?? undefined : undefined;
      if (!n) {
        if (u.cargo > 0) {
          u.order = makeOrder('return', u.x, u.y);
          return;
        }
        this.nextOrder(u);
        return;
      }
      o.targetId = n.id;
      o.x = n.x;
      o.y = n.y;
      u.path = null;
    }
    if (u.cargo > 0 && u.cargoType !== n.rtype) {
      u.order = makeOrder('return', u.x, u.y);
      u.lastNodeId = n.id;
      return;
    }
    const carry = this.carryOf(u.owner);
    if (u.cargo >= carry) {
      u.lastNodeId = n.id;
      u.order = makeOrder('return', u.x, u.y);
      return;
    }
    if (this.edgeDist(u, n) > 8) {
      // Approach from our side so workers spread around the node.
      const ap = this.approachPoint(u, n, 1);
      if (this.moveTo(u, ap.x, ap.y, 3, dt) && this.edgeDist(u, n) > 14) {
        u.x += (ap.x - u.x) * 0.5;
        u.y += (ap.y - u.y) * 0.5;
      }
      return;
    }
    u.vx = 0;
    u.vy = 0;
    this.face(u, n.x, n.y, dt);
    let rate = 1;
    if (this.buff(u.owner, 'forage')) rate *= 1.6;
    if (this.players[u.owner].hungry) rate *= 0.7;
    u.gatherT += dt * rate;
    u.attackAnim = 0.15;
    if (u.gatherT >= 1.5) {
      u.gatherT = 0;
      const take = Math.min(carry - u.cargo, n.amount, 5);
      n.amount -= take;
      u.cargo += take;
      u.cargoType = n.rtype;
      if (n.amount <= 0) {
        n.dead = true;
      }
      if (u.cargo >= carry || n.dead) {
        u.lastNodeId = n.id;
        u.order = makeOrder('return', u.x, u.y);
        u.order.targetId = -1;
      }
    }
  }

  private returnTick(u: Unit, dt: number) {
    if (u.cargo <= 0) {
      this.resumeGather(u);
      return;
    }
    let b = u.order.targetId >= 0 ? (this.get(u.order.targetId) as Building | undefined) : undefined;
    if (!b || b.kind !== 'building' || !b.built || b.owner !== u.owner) {
      b = this.nearestDropoff(u.owner, u.x, u.y) ?? undefined;
      if (!b) {
        u.vx *= 0.8;
        u.vy *= 0.8;
        return;
      }
      u.order.targetId = b.id;
    }
    if (this.edgeDist(u, b) > 10) {
      const ap = this.approachPoint(u, b, 2);
      this.moveTo(u, ap.x, ap.y, 4, dt);
      return;
    }
    const p = this.players[u.owner];
    let amt = u.cargo * FACTIONS[p.faction].mods.gather;
    if (p.ai) amt *= DIFFICULTY[p.difficulty].gather;
    p.res[u.cargoType!] += amt;
    p.stats.gathered += amt;
    this.events.push({ type: 'gather', owner: u.owner, x: u.x, y: u.y, subtype: u.cargoType! });
    u.cargo = 0;
    this.resumeGather(u);
  }

  private resumeGather(u: Unit) {
    const last = this.byId.get(u.lastNodeId) as ResourceNode | undefined;
    if (u.queue.length) {
      this.nextOrder(u);
      return;
    }
    if (last && last.kind === 'resource') {
      const n = last.dead ? this.nearestNode(last.x, last.y, last.rtype, 700) : last;
      if (n) {
        u.order = makeOrder('gather', n.x, n.y, n.id);
        u.lastNodeId = n.id;
        u.path = null;
        return;
      }
    }
    u.order = makeOrder('idle', u.x, u.y);
    u.path = null;
  }

  private buildTick(u: Unit, dt: number) {
    const b = this.get(u.order.targetId) as Building | undefined;
    if (!b || b.kind !== 'building' || (b.built && b.hp >= b.maxHp)) {
      // Help with the next unfinished chamber nearby.
      const next = this.buildings.find((o) => !o.dead && o.owner === u.owner && !o.built && Math.hypot(o.x - u.x, o.y - u.y) < 500);
      if (next && !u.queue.length) {
        u.order = makeOrder('build', next.x, next.y, next.id);
        u.path = null;
        return;
      }
      this.nextOrder(u);
      return;
    }
    if (this.edgeDist(u, b) > 10) {
      const ap = this.approachPoint(u, b, 2);
      this.moveTo(u, ap.x, ap.y, 4, dt);
      return;
    }
    u.vx = 0;
    u.vy = 0;
    this.face(u, b.x, b.y, dt);
    u.attackAnim = 0.2;
    const def = BUILDINGS[b.type];
    const f = FACTIONS[this.players[u.owner].faction];
    if (!b.built) {
      // Diminishing returns for many builders.
      let builders = 0;
      this.spatial.query(b.x, b.y, b.radius + 30, (o) => {
        if (o.owner === u.owner && o.order.type === 'build' && o.order.targetId === b.id) builders++;
      });
      const eff = 1 / Math.sqrt(Math.max(1, builders));
      const step = (dt / (def.buildTime * f.mods.build)) * eff;
      b.progress = Math.min(1, b.progress + step);
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * step);
      if (b.progress >= 1) {
        b.built = true;
        this.players[u.owner].stats.built++;
        this.events.push({ type: 'buildingDone', owner: u.owner, x: b.x, y: b.y, text: `${def.name} complete.` });
        this.recountPop();
      }
    } else {
      // Repair.
      b.hp = Math.min(b.maxHp, b.hp + (b.maxHp / (def.buildTime * 3)) * dt);
    }
  }

  // ---------------------------------------------------------------- wildlife

  private updateCreature(u: Unit, def: UnitDef, dt: number) {
    u.scanT -= dt;
    if (def.id === 'aphid') {
      this.wander(u, 90, dt, 0.4);
      return;
    }
    let t: Entity | undefined = u.targetId >= 0 ? this.get(u.targetId) : undefined;
    if (t && (t.kind === 'resource' || t.dead)) t = undefined;
    const leash = def.id === 'wasp' ? 99999 : def.id === 'centipede' ? 340 : 330;
    if (t && Math.hypot(u.homeX - u.x, u.homeY - u.y) > leash) {
      t = undefined;
      u.targetId = -1;
      u.order = makeOrder('move', u.homeX, u.homeY);
    }
    if (!t && u.scanT <= 0 && !def.passive) {
      u.scanT = 0.5;
      const found = this.findTarget(u, def.stationary ? def.range + u.radius + 24 : Math.min(170, this.visionOf(u)));
      // Wildlife is territorial: it only hunts intruders near its lair.
      const territorial = def.id !== 'wasp' && !def.stationary;
      if (found && (!territorial || Math.hypot(found.x - u.homeX, found.y - u.homeY) < 280)) {
        t = found;
        u.targetId = found.id;
      }
    }
    if (t) {
      if (!this.engage(u, t as Unit | Building, dt, !def.stationary)) u.targetId = -1;
      return;
    }
    u.targetId = -1;
    if (def.stationary) return;
    if (u.order.type === 'move' || u.order.type === 'attackMove') {
      if (this.moveTo(u, u.order.x, u.order.y, 24, dt)) u.order = makeOrder('idle', u.x, u.y);
      return;
    }
    this.wander(u, def.id === 'centipede' ? 110 : 200, dt, 0.5);
  }

  private wander(u: Unit, radius: number, dt: number, speedFrac: number) {
    if (u.order.type !== 'move') {
      u.vx *= 0.9;
      u.vy *= 0.9;
      if (this.rng.next() < dt * 0.25) {
        const a = this.rng.range(0, Math.PI * 2);
        const r = this.rng.range(20, radius);
        u.order = makeOrder('move', u.homeX + Math.cos(a) * r, u.homeY + Math.sin(a) * r);
        u.path = null;
      }
      return;
    }
    const before = u.slowT;
    u.slowT = speedFrac < 0.6 ? Math.max(u.slowT, 0.05) : u.slowT;
    if (this.moveTo(u, u.order.x, u.order.y, 16, dt)) u.order = makeOrder('idle', u.x, u.y);
    u.slowT = before > 0 ? u.slowT : 0;
  }

  private updateWildlife(dt: number) {
    // Aphid tending: colonies near aphids receive honeydew.
    this.aphidT += dt;
    if (this.aphidT >= 2) {
      this.aphidT = 0;
      for (const u of this.units) {
        if (u.dead || u.type !== 'aphid') continue;
        let best: Building | null = null;
        let bd = 280;
        for (const b of this.buildings) {
          if (b.dead || b.owner < 0 || !b.built) continue;
          const d = Math.hypot(b.x - u.x, b.y - u.y);
          if (d < bd) {
            bd = d;
            best = b;
          }
        }
        if (best) {
          this.players[best.owner].res.food += 0.7;
          u.homeX = u.homeX * 0.9 + best.x * 0.1;
          u.homeY = u.homeY * 0.9 + best.y * 0.1;
        }
      }
    }
    if (this.cfg.mode === 'survival') {
      this.survivalTick(dt);
      return;
    }
    // Periodic wasp raids.
    this.waspTimer -= dt;
    if (this.waspTimer <= 0) {
      const alive = this.players.filter((p) => p.alive);
      if (!alive.length) return;
      const target = this.rng.pick(alive);
      const n = 2 + Math.min(4, Math.floor(this.time / 600));
      for (let i = 0; i < n; i++) {
        const w = this.spawnUnit(NATURE, 'wasp', this.waspNest.x + this.rng.range(-40, 40), this.waspNest.y + this.rng.range(-20, 20));
        w.homeX = target.startX;
        w.homeY = target.startY;
        w.order = makeOrder('attackMove', target.startX, target.startY);
      }
      this.events.push({ type: 'wave', owner: target.id, x: target.startX, y: target.startY, text: 'A wasp raid is flying toward a colony!' });
      this.waspTimer = this.rng.range(210, 280);
    }
  }

  private survivalTick(dt: number) {
    const human = this.players[0];
    if (!human.alive) return;
    const s = this.survival;
    s.nextT -= dt;
    if (s.nextT > 0) return;
    if (s.wave >= SURVIVAL_WAVES) {
      const remaining = this.units.some((u) => !u.dead && u.owner === NATURE && u.type !== 'aphid' && u.type !== 'beetle');
      if (!remaining) {
        this.over = true;
        this.winner = 0;
        this.events.push({ type: 'victory', owner: 0, x: 0, y: 0, text: 'The colony survived every wave!' });
      }
      s.nextT = 2;
      return;
    }
    s.wave++;
    const w = s.wave;
    const pool: string[] = ['spider'];
    if (w >= 2) pool.push('wasp');
    if (w >= 4) pool.push('mantis');
    if (w >= 6) pool.push('beetle');
    const count = 3 + Math.floor(w * 1.6);
    const W = this.map.w * TILE, H = this.map.h * TILE;
    const edge = this.rng.int(0, 3);
    for (let i = 0; i < count; i++) {
      const t = this.rng.pick(pool);
      let x = 0, y = 0;
      const k = this.rng.range(0.15, 0.85);
      if (edge === 0) [x, y] = [W * k, 60];
      else if (edge === 1) [x, y] = [W - 60, H * k];
      else if (edge === 2) [x, y] = [W * k, H - 60];
      else [x, y] = [60, H * k];
      const c = this.spawnUnit(NATURE, t, x, y);
      c.homeX = human.startX;
      c.homeY = human.startY;
      c.order = makeOrder('attackMove', human.startX, human.startY);
      if (t === 'beetle') c.targetId = this.players[0].queenId;
    }
    if (w % 4 === 0) {
      const c = this.spawnUnit(NATURE, 'centipede', W / 2, edge % 2 ? H - 80 : 80);
      c.homeX = human.startX;
      c.homeY = human.startY;
      c.order = makeOrder('attackMove', human.startX, human.startY);
    }
    // Survival creatures hunt anywhere.
    this.events.push({ type: 'wave', owner: 0, x: human.startX, y: human.startY, text: `Wave ${w} of ${SURVIVAL_WAVES} is coming!` });
    s.nextT = 75 + Math.min(30, w * 2);
  }

  // ---------------------------------------------------------------- buildings

  private updateBuilding(b: Building, dt: number) {
    if (!b.built) return;
    const def = BUILDINGS[b.type];
    const p = this.players[b.owner];
    const f = FACTIONS[p.faction];
    if (b.type === 'queen') p.pher = Math.min(100, p.pher + dt * 0.6);
    if (def.foodPerSec) p.res.food += def.foodPerSec * f.mods.farm * dt;
    // Production.
    const item = b.queue[0];
    if (item) {
      const def2 = unitDef(item.unit);
      const queenAlive = !!this.get(p.queenId);
      if (item.t === 0 && p.popUsed + def2.pop > p.popCap) {
        if (this.time - p.lastPopWarnT > 15) {
          p.lastPopWarnT = this.time;
          this.events.push({ type: 'notice', owner: p.id, x: b.x, y: b.y, text: 'Population limit reached. Build a Nursery.' });
        }
      } else if (queenAlive) {
        if (item.t === 0) p.popUsed += def2.pop;
        item.t += dt;
        if (item.t >= item.total) {
          b.queue.shift();
          this.finishTraining(b, item.unit);
        }
      }
    }
    if (b.research) {
      b.research.t += dt;
      if (b.research.t >= b.research.total) {
        const id = b.research.id;
        p.upgrades.push(id);
        b.research = null;
        if (id === 'queenHealth') {
          const q = this.get(p.queenId);
          if (q && q.kind === 'unit') {
            q.maxHp *= 1.5;
            q.hp *= 1.5;
          }
        }
        this.events.push({ type: 'researchDone', owner: p.id, x: b.x, y: b.y, text: `Evolution complete: ${RESEARCH[id].name}.` });
      }
    }
    if (b.cd > 0) b.cd -= dt;
    if (def.attack && b.cd <= 0) {
      const range = def.attack.range;
      let target: Unit | null = null;
      let bd = range + 1;
      this.spatial.query(b.x, b.y, range, (o) => {
        if (!this.isEnemy(b.owner, o.owner)) return;
        if (o.owner === NATURE && (unitDef(o.type).passive && o.targetId < 0)) return;
        const d = Math.hypot(o.x - b.x, o.y - b.y);
        if (d < bd) {
          bd = d;
          target = o;
        }
      });
      if (target) {
        const t = target as Unit;
        let dmg = def.attack.damage * f.mods.tower;
        if (this.hasUpgrade(b.owner, 'venom')) dmg *= 1.3;
        const pr = this.projectiles.find((q) => !q.active) ?? this.blankProjectile();
        if (!this.projectiles.includes(pr)) this.projectiles.push(pr);
        Object.assign(pr, {
          active: true, x: b.x, y: b.y - b.radius * 0.6, targetId: t.id, tx: t.x, ty: t.y,
          speed: def.attack.projectileSpeed, damage: dmg, owner: b.owner, sourceId: -1, splash: 24, kind: 'acid',
        });
        b.cd = def.attack.cooldown;
      } else b.cd = 0.3;
    }
    if ((def.healAura || def.slowAura) && this.tick % 10 === 0) {
      const aura = def.healAura ?? def.slowAura!;
      this.spatial.query(b.x, b.y, aura.range, (o) => {
        if (def.healAura && o.owner === b.owner && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + def.healAura.hps * 0.5);
        if (def.slowAura && this.isEnemy(b.owner, o.owner) && o.owner !== NATURE) o.slowT = Math.max(o.slowT, 0.6);
        if (def.slowAura && o.owner === NATURE && o.type !== 'aphid') o.slowT = Math.max(o.slowT, 0.6);
      });
    }
  }

  private finishTraining(b: Building, type: string) {
    const p = this.players[b.owner];
    const spot = this.exitPoint(b);
    const u = this.spawnUnit(b.owner, type, spot.x, spot.y);
    p.stats.trained++;
    this.events.push({ type: 'unitReady', owner: b.owner, x: u.x, y: u.y, subtype: type });
    if (b.hasRally) {
      // Rally on a resource node sends workers to gather.
      let node: ResourceNode | null = null;
      for (const n of this.nodes) if (!n.dead && Math.hypot(n.x - b.rallyX, n.y - b.rallyY) < n.radius + 10) node = n;
      if (node && unitDef(type).gather) {
        u.order = makeOrder('gather', node.x, node.y, node.id);
        u.lastNodeId = node.id;
      } else {
        u.order = makeOrder(unitDef(type).damage > 0 ? 'attackMove' : 'move', b.rallyX + this.rng.range(-20, 20), b.rallyY + this.rng.range(-20, 20));
        u.order.tol = 14;
      }
    } else if (unitDef(type).gather) {
      const node = this.nearestNode(u.x, u.y, null, 600);
      if (node) {
        u.order = makeOrder('gather', node.x, node.y, node.id);
        u.lastNodeId = node.id;
      }
    } else {
      u.order = makeOrder('idle', b.rallyX + this.rng.range(-30, 30), b.rallyY + this.rng.range(-10, 20));
      u.order.type = 'move';
      u.order.tol = 14;
    }
  }

  exitPoint(b: Building): { x: number; y: number } {
    const s = b.size;
    for (let ring = 0; ring < 4; ring++) {
      const cand: [number, number][] = [];
      for (let x = b.tx - 1 - ring; x <= b.tx + s + ring; x++) {
        cand.push([x, b.ty + s + ring]);
        cand.push([x, b.ty - 1 - ring]);
      }
      for (let y = b.ty - ring; y < b.ty + s + ring; y++) {
        cand.push([b.tx - 1 - ring, y]);
        cand.push([b.tx + s + ring, y]);
      }
      cand.sort((a, c) => Math.hypot(a[0] * TILE - b.rallyX, a[1] * TILE - b.rallyY) - Math.hypot(c[0] * TILE - b.rallyX, c[1] * TILE - b.rallyY));
      for (const [x, y] of cand) if (!isBlocked(this.map, x, y)) return { x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 };
    }
    return { x: b.x, y: b.y + b.radius + 20 };
  }

  // ---------------------------------------------------------------- projectiles

  private updateProjectiles(dt: number) {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      const t = this.get(p.targetId);
      if (t) {
        p.tx = t.x;
        p.ty = t.y;
      }
      const dx = p.tx - p.x, dy = p.ty - p.y;
      const d = Math.hypot(dx, dy);
      const step = p.speed * dt;
      if (d <= step + 4) {
        p.active = false;
        const src = (this.get(p.sourceId) as Unit | undefined) ?? null;
        if (t && t.kind !== 'resource') {
          this.damage(t, p.damage, src && src.kind === 'unit' ? src : null, p.owner, true);
          if (p.kind === 'silk' && t.kind === 'unit') t.slowT = Math.max(t.slowT, 1.5);
        }
        if (p.splash > 0) {
          this.spatial.query(p.tx, p.ty, p.splash, (o) => {
            if (o !== t && this.isEnemy(p.owner, o.owner) && !(o.owner === NATURE && o.type === 'aphid')) this.damage(o, p.damage * 0.4, null, p.owner, true);
          });
        }
        this.events.push({ type: 'hit', owner: -3, x: p.tx, y: p.ty, subtype: p.kind });
        continue;
      }
      p.x += (dx / d) * step;
      p.y += (dy / d) * step;
    }
  }

  // ---------------------------------------------------------------- fog & bookkeeping

  updateFog(force: boolean) {
    const w = this.map.w, h = this.map.h;
    for (let pid = 0; pid < this.players.length; pid++) {
      if (!force && this.players[pid].ai && this.tick % 20 !== 0) continue;
      const fog = this.fog[pid];
      fog.vis.fill(0);
      const mark = (x: number, y: number, r: number) => {
        const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
        const rt = Math.ceil(r / TILE);
        const r2 = (r / TILE) * (r / TILE);
        for (let dy = -rt; dy <= rt; dy++) {
          const yy = ty + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -rt; dx <= rt; dx++) {
            if (dx * dx + dy * dy > r2) continue;
            const xx = tx + dx;
            if (xx < 0 || xx >= w) continue;
            const i = yy * w + xx;
            fog.vis[i] = 1;
            fog.explored[i] = 1;
          }
        }
      };
      for (const u of this.units) if (!u.dead && u.owner === pid) mark(u.x, u.y, this.visionOf(u));
      for (const b of this.buildings) if (!b.dead && b.owner === pid) mark(b.x, b.y, b.built ? BUILDINGS[b.type].vision : 120);
    }
    for (const b of this.buildings) {
      if (b.dead) continue;
      for (let pid = 0; pid < this.players.length; pid++) if (this.isVisibleTo(pid, b.x, b.y)) b.seenBy |= 1 << pid;
    }
  }

  recountPop() {
    for (const p of this.players) {
      p.popUsed = 0;
      p.popCap = 0;
    }
    for (const u of this.units) if (!u.dead && u.owner >= 0) this.players[u.owner].popUsed += unitDef(u.type).pop;
    for (const b of this.buildings) {
      if (b.dead || b.owner < 0) continue;
      const p = this.players[b.owner];
      if (b.built) p.popCap += BUILDINGS[b.type].pop ?? 0;
      const item = b.queue[0];
      if (item && item.t > 0) p.popUsed += unitDef(item.unit).pop;
    }
    for (const p of this.players) p.popCap = Math.min(MAX_POP, p.popCap);
  }

  private cleanup() {
    if (this.units.some((u) => u.dead)) {
      for (const u of this.units) if (u.dead) this.byId.delete(u.id);
      this.units = this.units.filter((u) => !u.dead);
    }
    if (this.buildings.some((b) => b.dead)) {
      for (const b of this.buildings) if (b.dead) this.byId.delete(b.id);
      this.buildings = this.buildings.filter((b) => !b.dead);
    }
    if (this.nodes.some((n) => n.dead)) {
      for (const n of this.nodes) if (n.dead) this.byId.delete(n.id);
      this.nodes = this.nodes.filter((n) => !n.dead);
    }
  }

  private checkVictory() {
    if (this.over) return;
    const human = this.players[0];
    if (!human.alive) {
      this.over = true;
      this.winner = -1;
      this.events.push({ type: 'defeat', owner: 0, x: 0, y: 0, text: 'Your queen has fallen.' });
      return;
    }
    if (this.cfg.mode === 'skirmish') {
      const alive = this.players.filter((p) => p.alive);
      if (alive.length === 1) {
        this.over = true;
        this.winner = alive[0].id;
        this.events.push({ type: alive[0].id === 0 ? 'victory' : 'defeat', owner: 0, x: 0, y: 0, text: 'All rival queens have fallen!' });
      }
    }
  }

  /** Helper for UI and tests: the defs a building can construct. */
  static buildable(): BuildingDef[] {
    return Object.values(BUILDINGS).filter((b) => b.buildable);
  }
}
