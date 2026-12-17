// Game construction and persistence (save/load).
import { AIController, type AIState } from './ai';
import { TILE } from './map';
import type { Building, GameConfig, ResourceNode, Unit } from './types';
import { World, type Player } from './world';

export const SAVE_VERSION = 1;

export function createGame(cfg: GameConfig): World {
  const world = new World(cfg);
  for (const p of world.players) if (p.ai) world.ai.push(new AIController(world, p.id));
  return world;
}

export interface SaveData {
  version: number;
  savedAt: string;
  cfg: GameConfig;
  time: number;
  tick: number;
  nextId: number;
  rng: number;
  players: Player[];
  units: Unit[];
  buildings: Building[];
  nodes: ResourceNode[];
  explored: string[];
  waspTimer: number;
  survival: { wave: number; nextT: number };
  ai: AIState[];
}

function encode(a: Uint8Array): string {
  let s = '';
  let run = 0;
  let cur = a[0];
  // Run-length encode the explored mask: "value:count," pairs.
  for (let i = 0; i < a.length; i++) {
    if (a[i] === cur) run++;
    else {
      s += `${cur}:${run},`;
      cur = a[i];
      run = 1;
    }
  }
  s += `${cur}:${run}`;
  return s;
}

function decode(s: string, out: Uint8Array) {
  let i = 0;
  for (const part of s.split(',')) {
    const [v, n] = part.split(':').map(Number);
    out.fill(v, i, i + n);
    i += n;
  }
}

export function serialize(world: World): SaveData {
  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    cfg: world.cfg,
    time: world.time,
    tick: world.tick,
    nextId: world.nextId,
    rng: world.rng.state,
    players: structuredClone(world.players),
    units: world.units.filter((u) => !u.dead).map((u) => ({ ...u, path: null, pathPending: false, queue: [...u.queue], order: { ...u.order } })),
    buildings: world.buildings.filter((b) => !b.dead).map((b) => structuredClone(b)),
    nodes: world.nodes.filter((n) => !n.dead).map((n) => ({ ...n })),
    explored: world.fog.map((f) => encode(f.explored)),
    waspTimer: world.waspTimer,
    survival: { ...world.survival },
    ai: world.ai.map((a) => (a as AIController).serialize()),
  };
}

export function deserialize(data: SaveData): World {
  if (data.version !== SAVE_VERSION) throw new Error('Incompatible save version');
  const world = new World(data.cfg, { skipSpawn: true });
  world.time = data.time;
  world.tick = data.tick;
  world.nextId = data.nextId;
  world.rng.state = data.rng;
  world.players = data.players;
  world.waspTimer = data.waspTimer;
  world.survival = { ...data.survival };
  for (const n of data.nodes) {
    world.nodes.push(n);
    world.byId.set(n.id, n);
  }
  for (const b of data.buildings) {
    world.buildings.push(b);
    world.byId.set(b.id, b);
    for (let y = b.ty; y < b.ty + b.size; y++) for (let x = b.tx; x < b.tx + b.size; x++) world.map.occ[y * world.map.w + x]++;
  }
  for (const u of data.units) {
    u.path = null;
    u.pathPending = false;
    world.units.push(u);
    world.byId.set(u.id, u);
  }
  data.explored.forEach((s, i) => decode(s, world.fog[i].explored));
  for (const st of data.ai) world.ai.push(new AIController(world, st.pid, st));
  world.recountPop();
  world.updateFog(true);
  return world;
}

const SLOT_PREFIX = 'antEmpire.save.';

export interface SlotInfo {
  slot: number;
  savedAt: string;
  label: string;
}

export function saveToSlot(world: World, slot: number, storage: Storage = localStorage) {
  const data = serialize(world);
  storage.setItem(SLOT_PREFIX + slot, JSON.stringify(data));
}

export function loadFromSlot(slot: number, storage: Storage = localStorage): World | null {
  const raw = storage.getItem(SLOT_PREFIX + slot);
  if (!raw) return null;
  return deserialize(JSON.parse(raw) as SaveData);
}

export function listSlots(storage: Storage = localStorage): (SlotInfo | null)[] {
  const out: (SlotInfo | null)[] = [];
  for (let i = 0; i < 4; i++) {
    const raw = storage.getItem(SLOT_PREFIX + i);
    if (!raw) {
      out.push(null);
      continue;
    }
    try {
      const d = JSON.parse(raw) as SaveData;
      const mins = Math.floor(d.time / 60);
      out.push({ slot: i, savedAt: d.savedAt, label: `${d.cfg.mode === 'survival' ? 'Survival' : 'Skirmish'} · ${d.players[0].faction} · ${mins} min` });
    } catch {
      out.push(null);
    }
  }
  return out;
}

export const worldPx = (tiles: number) => tiles * TILE;
