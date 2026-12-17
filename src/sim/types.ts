// Core simulation types. The simulation never touches the DOM so it can run
// headless in tests and (later) on a server for multiplayer lockstep.

export type ResType = 'food' | 'plant' | 'protein' | 'water';
export const RES_TYPES: ResType[] = ['food', 'plant', 'protein', 'water'];
export type Cost = Partial<Record<ResType, number>>;

/** Owner id used for neutral and hostile wildlife. */
export const NATURE = -1;

export type OrderType =
  | 'idle'
  | 'move'
  | 'attackMove'
  | 'attack'
  | 'gather'
  | 'return'
  | 'build'
  | 'patrol'
  | 'hold';

export interface Order {
  type: OrderType;
  x: number;
  y: number;
  targetId: number;
  /** Second point for patrol. */
  x2: number;
  y2: number;
  /** Arrival tolerance in px (grows with group size). */
  tol: number;
}

export function makeOrder(type: OrderType, x = 0, y = 0, targetId = -1): Order {
  return { type, x, y, targetId, x2: 0, y2: 0, tol: 8 };
}

export interface Unit {
  kind: 'unit';
  id: number;
  owner: number;
  type: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  order: Order;
  queue: Order[];
  /** Order to resume after an automatic engagement. */
  resume: Order | null;
  path: number[] | null;
  pathIdx: number;
  pathGoalX: number;
  pathGoalY: number;
  pathPending: boolean;
  repathT: number;
  cd: number;
  targetId: number;
  cargoType: ResType | null;
  cargo: number;
  lastNodeId: number;
  gatherT: number;
  kills: number;
  vet: number;
  anim: number;
  attackAnim: number;
  stuckT: number;
  slowT: number;
  burnT: number;
  burnDps: number;
  lastHitBy: number;
  lastHitT: number;
  homeX: number;
  homeY: number;
  flying: boolean;
  scanT: number;
}

export interface QueueItem {
  unit: string;
  t: number;
  total: number;
}

export interface Building {
  kind: 'building';
  id: number;
  owner: number;
  type: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  size: number;
  radius: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  built: boolean;
  progress: number;
  queue: QueueItem[];
  research: { id: string; t: number; total: number } | null;
  rallyX: number;
  rallyY: number;
  hasRally: boolean;
  cd: number;
  /** Bitmask of players that have seen this building (for fog memory). */
  seenBy: number;
  lastHitT: number;
}

export type NodeArt =
  | 'seed'
  | 'leaf'
  | 'fruit'
  | 'mushroom'
  | 'droplet'
  | 'carcass'
  | 'crumb'
  | 'honeydew';

export interface ResourceNode {
  kind: 'resource';
  id: number;
  owner: number;
  rtype: ResType;
  art: NodeArt;
  x: number;
  y: number;
  amount: number;
  max: number;
  radius: number;
  dead: boolean;
  variant: number;
}

export type Entity = Unit | Building | ResourceNode;

export interface Projectile {
  active: boolean;
  x: number;
  y: number;
  targetId: number;
  tx: number;
  ty: number;
  speed: number;
  damage: number;
  owner: number;
  sourceId: number;
  splash: number;
  kind: 'acid' | 'silk' | 'venom';
}

export type GameEventType =
  | 'underAttack'
  | 'unitReady'
  | 'buildingDone'
  | 'researchDone'
  | 'death'
  | 'hit'
  | 'gather'
  | 'notice'
  | 'victory'
  | 'defeat'
  | 'wave'
  | 'ability';

export interface GameEvent {
  type: GameEventType;
  owner: number;
  x: number;
  y: number;
  text?: string;
  subtype?: string;
}

export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert' | 'nightmare';

export interface PlayerSetup {
  faction: string;
  ai: boolean;
  difficulty: Difficulty;
  name?: string;
}

export type GameMode = 'skirmish' | 'survival';

export interface GameConfig {
  mode: GameMode;
  seed: number;
  mapSize: 'small' | 'medium' | 'large';
  startRes: 'low' | 'standard' | 'high';
  players: PlayerSetup[];
}
