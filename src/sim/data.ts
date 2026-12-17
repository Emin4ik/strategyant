// Data-driven game content. New units, buildings, research and factions are
// added here without touching the simulation systems.
import type { Cost } from './types';

export type ArtKind =
  | 'worker'
  | 'scout'
  | 'soldier'
  | 'major'
  | 'spitter'
  | 'medic'
  | 'guard'
  | 'queen'
  | 'raider'
  | 'lancer'
  | 'siege'
  | 'archer'
  | 'sentinel'
  | 'gardener'
  | 'spider'
  | 'beetle'
  | 'wasp'
  | 'centipede'
  | 'antlion'
  | 'aphid'
  | 'mantis';

export interface UnitDef {
  id: string;
  name: string;
  desc: string;
  cost: Cost;
  pop: number;
  buildTime: number;
  hp: number;
  armor: number;
  speed: number;
  damage: number;
  range: number;
  cooldown: number;
  vision: number;
  radius: number;
  tags: string[];
  art: ArtKind;
  size: number;
  hotkey: string;
  ranged?: boolean;
  projectileSpeed?: number;
  splash?: number;
  gather?: boolean;
  build?: boolean;
  flying?: boolean;
  /** Hit points healed per second on nearby allies. */
  heal?: number;
  /** Damage multipliers against targets carrying a tag. */
  bonus?: Record<string, number>;
  /** Buildings (by id) or research (prefixed "r:") required to train. */
  requires?: string[];
  /** Damage over time applied on hit (per second, 4s). */
  burn?: number;
  /** Protein left behind when a creature dies. */
  loot?: number;
  /** Creature only: ignores ants unless provoked. */
  passive?: boolean;
  /** Creature only: never moves. */
  stationary?: boolean;
}

export interface BuildingDef {
  id: string;
  name: string;
  desc: string;
  cost: Cost;
  buildTime: number;
  hp: number;
  armor: number;
  size: number;
  vision: number;
  hotkey: string;
  pop?: number;
  dropoff?: boolean;
  produces?: string[];
  research?: boolean;
  attack?: { damage: number; range: number; cooldown: number; projectileSpeed: number; splash?: number };
  healAura?: { hps: number; range: number };
  slowAura?: { factor: number; range: number };
  foodPerSec?: number;
  requires?: string[];
  /** Max territory distance this building projects (px). */
  territory: number;
  buildable: boolean;
}

export interface ResearchDef {
  id: string;
  name: string;
  desc: string;
  cost: Cost;
  time: number;
  hotkey: string;
  category: 'military' | 'economy' | 'biology' | 'colony';
  requires?: string[];
}

export interface AbilityDef {
  id: string;
  name: string;
  desc: string;
  cost: number;
  cooldown: number;
  duration: number;
  /** Needs a map target (area effect). */
  targeted?: boolean;
}

export interface FactionMods {
  gather: number;
  cost: number;
  train: number;
  hp: number;
  damage: number;
  speed: number;
  buildingHp: number;
  tower: number;
  farm: number;
  build: number;
  upkeep: number;
}

export type AIStyle = 'balanced' | 'aggressive' | 'swarm' | 'defensive' | 'economic' | 'raider';

export interface FactionDef {
  id: string;
  name: string;
  desc: string;
  strengths: string[];
  weaknesses: string[];
  body: string;
  shade: string;
  accent: string;
  mods: FactionMods;
  unique: UnitDef;
  ability: AbilityDef;
  aiStyle: AIStyle;
}

const C = (food = 0, plant = 0, protein = 0, water = 0): Cost => {
  const c: Cost = {};
  if (food) c.food = food;
  if (plant) c.plant = plant;
  if (protein) c.protein = protein;
  if (water) c.water = water;
  return c;
};

export const UNITS: Record<string, UnitDef> = {
  worker: {
    id: 'worker', name: 'Worker Ant', desc: 'Gathers resources and builds chambers.',
    cost: C(50), pop: 1, buildTime: 10, hp: 40, armor: 0, speed: 72, damage: 4, range: 14, cooldown: 1.2,
    vision: 200, radius: 7, tags: ['light', 'worker'], art: 'worker', size: 0.8, hotkey: 'Q', gather: true, build: true,
  },
  scout: {
    id: 'scout', name: 'Scout Ant', desc: 'Very fast explorer with long sight.',
    cost: C(40, 0, 0, 10), pop: 1, buildTime: 8, hp: 35, armor: 0, speed: 125, damage: 3, range: 14, cooldown: 1,
    vision: 360, radius: 6, tags: ['light'], art: 'scout', size: 0.75, hotkey: 'W',
  },
  soldier: {
    id: 'soldier', name: 'Soldier Ant', desc: 'Reliable melee fighter. Strong against ranged ants.',
    cost: C(45, 40), pop: 2, buildTime: 13, hp: 115, armor: 1, speed: 76, damage: 10, range: 16, cooldown: 1,
    vision: 230, radius: 9, tags: ['light'], art: 'soldier', size: 1, hotkey: 'Q', bonus: { ranged: 1.5, worker: 1.3 },
  },
  spitter: {
    id: 'spitter', name: 'Acid Spitter', desc: 'Ranged acid attacks. Melts armored targets.',
    cost: C(50, 50, 0, 25), pop: 2, buildTime: 15, hp: 70, armor: 0, speed: 70, damage: 12, range: 175, cooldown: 1.6,
    vision: 250, radius: 8, tags: ['light', 'ranged'], art: 'spitter', size: 0.95, hotkey: 'W', ranged: true,
    projectileSpeed: 320, bonus: { armored: 1.6, creature: 1.25 },
  },
  major: {
    id: 'major', name: 'Major Ant', desc: 'Heavy armored brawler. Crushes light soldiers.',
    cost: C(80, 80, 25), pop: 3, buildTime: 20, hp: 270, armor: 3, speed: 60, damage: 19, range: 18, cooldown: 1.4,
    vision: 230, radius: 12, tags: ['armored'], art: 'major', size: 1.3, hotkey: 'E', bonus: { light: 1.35, building: 1.3 },
    requires: ['research'],
  },
  medic: {
    id: 'medic', name: 'Medic Ant', desc: 'Tends to wounded ants nearby.',
    cost: C(60, 0, 0, 40), pop: 1, buildTime: 12, hp: 60, armor: 0, speed: 74, damage: 0, range: 90, cooldown: 1,
    vision: 220, radius: 7, tags: ['light', 'support'], art: 'medic', size: 0.85, hotkey: 'E', heal: 7,
    requires: ['research'],
  },
  guard: {
    id: 'guard', name: 'Royal Guard', desc: 'Elite defender. Fights hardest near the queen.',
    cost: C(110, 110, 60), pop: 4, buildTime: 26, hp: 480, armor: 5, speed: 58, damage: 25, range: 20, cooldown: 1.3,
    vision: 240, radius: 13, tags: ['armored', 'elite'], art: 'guard', size: 1.4, hotkey: 'R',
    requires: ['research', 'r:queenHealth'],
  },
};

export const QUEEN: UnitDef = {
  id: 'queen', name: 'Queen Ant', desc: 'Heart of the colony. If she dies, the colony falls.',
  cost: {}, pop: 0, buildTime: 0, hp: 1500, armor: 4, speed: 30, damage: 30, range: 24, cooldown: 1.6,
  vision: 280, radius: 22, tags: ['armored', 'queen'], art: 'queen', size: 2.1, hotkey: '',
};

export const CREATURES: Record<string, UnitDef> = {
  spider: {
    id: 'spider', name: 'Wolf Spider', desc: 'Roaming hunter that preys on lone ants.',
    cost: {}, pop: 0, buildTime: 0, hp: 300, armor: 1, speed: 84, damage: 17, range: 22, cooldown: 1.3,
    vision: 230, radius: 16, tags: ['creature'], art: 'spider', size: 1.5, hotkey: '', loot: 220,
  },
  beetle: {
    id: 'beetle', name: 'Ground Beetle', desc: 'Peaceful unless attacked. Very tough shell.',
    cost: {}, pop: 0, buildTime: 0, hp: 520, armor: 5, speed: 40, damage: 17, range: 20, cooldown: 1.5,
    vision: 160, radius: 17, tags: ['creature', 'armored'], art: 'beetle', size: 1.6, hotkey: '', loot: 260, passive: true,
  },
  wasp: {
    id: 'wasp', name: 'Raider Wasp', desc: 'Flying raider that attacks colonies from its nest.',
    cost: {}, pop: 0, buildTime: 0, hp: 170, armor: 1, speed: 120, damage: 18, range: 20, cooldown: 1.2,
    vision: 260, radius: 13, tags: ['creature', 'flying'], art: 'wasp', size: 1.3, hotkey: '', loot: 120, flying: true,
  },
  antlion: {
    id: 'antlion', name: 'Antlion Pit', desc: 'Lurks in a sand pit. Deadly to ants that wander close.',
    cost: {}, pop: 0, buildTime: 0, hp: 420, armor: 3, speed: 0, damage: 36, range: 46, cooldown: 1.5,
    vision: 120, radius: 20, tags: ['creature', 'armored'], art: 'antlion', size: 1.4, hotkey: '', loot: 200, stationary: true,
  },
  mantis: {
    id: 'mantis', name: 'Praying Mantis', desc: 'Ambush predator with a long reach.',
    cost: {}, pop: 0, buildTime: 0, hp: 600, armor: 2, speed: 55, damage: 34, range: 40, cooldown: 1.7,
    vision: 220, radius: 18, tags: ['creature'], art: 'mantis', size: 1.7, hotkey: '', loot: 300,
  },
  centipede: {
    id: 'centipede', name: 'Giant Centipede', desc: 'Boss. Guards the great fruit at the heart of the garden.',
    cost: {}, pop: 0, buildTime: 0, hp: 2600, armor: 4, speed: 72, damage: 42, range: 30, cooldown: 1.1,
    vision: 260, radius: 26, tags: ['creature', 'boss', 'armored'], art: 'centipede', size: 2.2, hotkey: '', loot: 600, splash: 40,
  },
  aphid: {
    id: 'aphid', name: 'Aphid', desc: 'Harmless. Colonies that tend aphids near their chambers receive honeydew.',
    cost: {}, pop: 0, buildTime: 0, hp: 30, armor: 0, speed: 22, damage: 0, range: 0, cooldown: 1,
    vision: 80, radius: 6, tags: ['creature', 'aphid'], art: 'aphid', size: 0.7, hotkey: '', loot: 20, passive: true,
  },
};

export const BUILDINGS: Record<string, BuildingDef> = {
  queen: {
    id: 'queen', name: "Queen's Chamber", desc: 'Colony headquarters. Stores resources, trains workers, grows pheromones.',
    cost: {}, buildTime: 1, hp: 2200, armor: 4, size: 4, vision: 340, hotkey: '', pop: 10, dropoff: true,
    produces: ['worker', 'scout'], territory: 900, buildable: false,
  },
  hatchery: {
    id: 'hatchery', name: 'Hatchery', desc: 'Hatches workers, scouts and medics. +5 population.',
    cost: C(60, 120), buildTime: 24, hp: 700, armor: 2, size: 3, vision: 260, hotkey: 'Q', pop: 5,
    produces: ['worker', 'scout', 'medic'], territory: 600, buildable: true,
  },
  storage: {
    id: 'storage', name: 'Food Storage', desc: 'Drop-off point for all resources. Build near distant fields.',
    cost: C(0, 75), buildTime: 16, hp: 450, armor: 2, size: 2, vision: 240, hotkey: 'W', dropoff: true, territory: 600,
    buildable: true,
  },
  nursery: {
    id: 'nursery', name: 'Nursery', desc: 'Raises larvae. +10 population.',
    cost: C(30, 100), buildTime: 20, hp: 450, armor: 1, size: 2, vision: 200, hotkey: 'E', pop: 10, territory: 400,
    buildable: true,
  },
  barracks: {
    id: 'barracks', name: 'Barracks', desc: 'Trains the colony army.',
    cost: C(60, 150), buildTime: 28, hp: 800, armor: 2, size: 3, vision: 240, hotkey: 'R',
    produces: ['soldier', 'spitter', 'major', 'guard', '$unique'], requires: ['hatchery'], territory: 500, buildable: true,
  },
  research: {
    id: 'research', name: 'Research Chamber', desc: 'Unlocks evolution and advanced units.',
    cost: C(60, 150, 20), buildTime: 28, hp: 600, armor: 1, size: 3, vision: 220, hotkey: 'T', research: true,
    requires: ['hatchery'], territory: 400, buildable: true,
  },
  farm: {
    id: 'farm', name: 'Fungus Farm', desc: 'Grows fungus that produces food over time.',
    cost: C(0, 100, 0, 40), buildTime: 24, hp: 400, armor: 1, size: 2, vision: 180, hotkey: 'A', foodPerSec: 1.1,
    territory: 400, buildable: true,
  },
  tower: {
    id: 'tower', name: 'Acid Defense Tower', desc: 'Sprays acid at nearby enemies.',
    cost: C(0, 120, 30, 20), buildTime: 24, hp: 650, armor: 3, size: 2, vision: 280, hotkey: 'S',
    attack: { damage: 15, range: 230, cooldown: 1.4, projectileSpeed: 360 }, requires: ['barracks'], territory: 300,
    buildable: true,
  },
  watchtower: {
    id: 'watchtower', name: 'Watchtower', desc: 'A tall twig lookout that sees far.',
    cost: C(0, 60), buildTime: 14, hp: 260, armor: 1, size: 1, vision: 500, hotkey: 'D', territory: 200, buildable: true,
  },
  healing: {
    id: 'healing', name: 'Healing Chamber', desc: 'Heals friendly ants nearby.',
    cost: C(80, 40, 0, 60), buildTime: 22, hp: 420, armor: 1, size: 2, vision: 200, hotkey: 'F',
    healAura: { hps: 5, range: 170 }, requires: ['research'], territory: 300, buildable: true,
  },
  tunnel: {
    id: 'tunnel', name: 'Defensive Tunnel', desc: 'Collapsing tunnels that slow enemies around them.',
    cost: C(0, 40), buildTime: 10, hp: 320, armor: 2, size: 1, vision: 160, hotkey: 'G',
    slowAura: { factor: 0.5, range: 80 }, territory: 200, buildable: true,
  },
};

export const RESEARCH: Record<string, ResearchDef> = {
  mandibles: { id: 'mandibles', name: 'Stronger Mandibles', desc: '+20% melee damage.', cost: C(100, 0, 50), time: 40, hotkey: 'Q', category: 'military' },
  exoskeleton: { id: 'exoskeleton', name: 'Improved Exoskeleton', desc: '+2 armor for all ants.', cost: C(100, 100), time: 45, hotkey: 'W', category: 'biology' },
  swiftLegs: { id: 'swiftLegs', name: 'Faster Movement', desc: '+15% movement speed.', cost: C(80, 0, 0, 40), time: 35, hotkey: 'E', category: 'biology' },
  carry: { id: 'carry', name: 'Larger Loads', desc: 'Workers carry +3 resources.', cost: C(80, 50), time: 30, hotkey: 'R', category: 'economy' },
  eggs: { id: 'eggs', name: 'Faster Egg Production', desc: '-25% training time.', cost: C(150, 0, 40), time: 45, hotkey: 'A', category: 'colony' },
  venom: { id: 'venom', name: 'Increased Venom', desc: '+30% ranged and tower damage.', cost: C(0, 0, 80, 60), time: 45, hotkey: 'S', category: 'military' },
  queenHealth: { id: 'queenHealth', name: 'Royal Vigor', desc: 'Queen +50% health and faster regeneration. Unlocks Royal Guard.', cost: C(150, 0, 100), time: 50, hotkey: 'D', category: 'colony' },
  nightVision: { id: 'nightVision', name: 'Night Vision', desc: 'No vision penalty at night.', cost: C(0, 0, 40, 60), time: 30, hotkey: 'F', category: 'biology' },
};

const baseMods: FactionMods = {
  gather: 1, cost: 1, train: 1, hp: 1, damage: 1, speed: 1, buildingHp: 1, tower: 1, farm: 1, build: 1, upkeep: 1,
};

export const FACTIONS: Record<string, FactionDef> = {
  black: {
    id: 'black', name: 'Black Ants', desc: 'A balanced, thrifty colony. Ideal for new commanders.',
    strengths: ['Efficient gathering', 'Cheaper units and chambers'], weaknesses: ['No standout army'],
    body: '#2a2320', shade: '#120e0c', accent: '#c9a25a',
    mods: { ...baseMods, gather: 1.15, cost: 0.9 },
    unique: {
      id: 'sentinel', name: 'Sentinel', desc: 'Black Ant veteran. Solid all-rounder that grows stronger quickly.',
      cost: C(90, 40, 10), pop: 2, buildTime: 16, hp: 170, armor: 2, speed: 76, damage: 14, range: 18, cooldown: 1.1,
      vision: 250, radius: 10, tags: ['armored'], art: 'sentinel', size: 1.12, hotkey: 'T',
    },
    ability: { id: 'forage', name: 'Forage Frenzy', desc: 'Workers gather 60% faster for 20s.', cost: 50, cooldown: 60, duration: 20 },
    aiStyle: 'balanced',
  },
  fire: {
    id: 'fire', name: 'Fire Ants', desc: 'Furious venomous swarms that hit first and hit hard.',
    strengths: ['Venom attacks', 'Fast unit production'], weaknesses: ['Weaker chambers and towers'],
    body: '#a8321b', shade: '#5c1709', accent: '#f0a040',
    mods: { ...baseMods, train: 0.8, damage: 1.12, buildingHp: 0.8, tower: 0.85 },
    unique: {
      id: 'lancer', name: 'Venom Lancer', desc: 'Stings with burning venom that keeps hurting.',
      cost: C(80, 30, 15), pop: 2, buildTime: 14, hp: 120, armor: 1, speed: 82, damage: 11, range: 18, cooldown: 1,
      vision: 230, radius: 9, tags: ['light'], art: 'lancer', size: 1.05, hotkey: 'T', burn: 5,
    },
    ability: { id: 'rage', name: 'Venom Rage', desc: 'Army attacks 45% faster for 15s.', cost: 50, cooldown: 70, duration: 15 },
    aiStyle: 'aggressive',
  },
  army: {
    id: 'army', name: 'Army Ants', desc: 'Nomadic hordes that overwhelm with numbers and speed.',
    strengths: ['Massive swarms', 'High mobility'], weaknesses: ['Hungry colony: higher upkeep'],
    body: '#6b4526', shade: '#33200f', accent: '#e0b070',
    mods: { ...baseMods, speed: 1.15, cost: 0.92, upkeep: 1.5, hp: 0.92 },
    unique: {
      id: 'raider', name: 'Raider', desc: 'Cheap, fast swarm fighter that strikes in numbers.',
      cost: C(40, 10), pop: 1, buildTime: 7, hp: 60, armor: 0, speed: 100, damage: 7, range: 14, cooldown: 0.8,
      vision: 220, radius: 7, tags: ['light'], art: 'raider', size: 0.85, hotkey: 'T',
    },
    ability: { id: 'march', name: 'Swarm March', desc: 'All ants move 40% faster for 15s.', cost: 50, cooldown: 60, duration: 15 },
    aiStyle: 'swarm',
  },
  carpenter: {
    id: 'carpenter', name: 'Carpenter Ants', desc: 'Master builders behind fortified wooden halls.',
    strengths: ['Strong chambers and towers', 'Durable heavy soldiers'], weaknesses: ['Slower reproduction'],
    body: '#2b211d', shade: '#140e0b', accent: '#c0503a',
    mods: { ...baseMods, buildingHp: 1.4, tower: 1.25, build: 1.3, train: 1.18, hp: 1.1 },
    unique: {
      id: 'siege', name: 'Siege Major', desc: 'Huge jaws that tear chambers apart.',
      cost: C(120, 80, 30), pop: 3, buildTime: 22, hp: 320, armor: 4, speed: 55, damage: 20, range: 20, cooldown: 1.5,
      vision: 220, radius: 13, tags: ['armored'], art: 'siege', size: 1.4, hotkey: 'T', bonus: { building: 2.5 },
    },
    ability: { id: 'bulwark', name: 'Bulwark', desc: 'Ants and chambers gain +6 armor for 20s.', cost: 50, cooldown: 70, duration: 20 },
    aiStyle: 'defensive',
  },
  leafcutter: {
    id: 'leafcutter', name: 'Leafcutter Ants', desc: 'Fungus farmers with the richest economy.',
    strengths: ['Fungus farms produce double', 'Excellent economy'], weaknesses: ['Expensive military units'],
    body: '#8a4a1c', shade: '#47230a', accent: '#9ccf5a',
    mods: { ...baseMods, farm: 2, gather: 1.05, cost: 1 },
    unique: {
      id: 'gardener', name: 'Leaf Knight', desc: 'Carries a leaf shield that blocks ranged attacks.',
      cost: C(90, 70, 10), pop: 2, buildTime: 16, hp: 190, armor: 3, speed: 70, damage: 12, range: 18, cooldown: 1.1,
      vision: 230, radius: 11, tags: ['armored', 'shield'], art: 'gardener', size: 1.15, hotkey: 'T',
    },
    ability: { id: 'bloom', name: 'Fungal Bloom', desc: 'Instantly harvest +200 food from the fungus gardens.', cost: 50, cooldown: 60, duration: 0 },
    aiStyle: 'economic',
  },
  weaver: {
    id: 'weaver', name: 'Weaver Ants', desc: 'Silk-spinning ambushers with fast scouts and archers.',
    strengths: ['Fast ranged units', 'Ambush silk'], weaknesses: ['Weaker underground defenses'],
    body: '#c99a3e', shade: '#7a5718', accent: '#f3e2a0',
    mods: { ...baseMods, speed: 1.08, buildingHp: 0.9 },
    unique: {
      id: 'archer', name: 'Silk Archer', desc: 'Long-range silk shots that slow targets.',
      cost: C(70, 40, 0, 20), pop: 2, buildTime: 14, hp: 75, armor: 0, speed: 86, damage: 10, range: 220, cooldown: 1.3,
      vision: 280, radius: 8, tags: ['light', 'ranged'], art: 'archer', size: 0.95, hotkey: 'T', ranged: true,
      projectileSpeed: 380,
    },
    ability: { id: 'snare', name: 'Silk Snare', desc: 'Enemies in the target area are slowed by 60% for 8s.', cost: 50, cooldown: 50, duration: 8, targeted: true },
    aiStyle: 'raider',
  },
};

export const FACTION_IDS = Object.keys(FACTIONS);

/** Unit definition lookup including faction-unique units, the queen and creatures. */
export function unitDef(type: string): UnitDef {
  const d = UNITS[type] ?? CREATURES[type];
  if (d) return d;
  if (type === 'queen') return QUEEN;
  for (const f of Object.values(FACTIONS)) if (f.unique.id === type) return f.unique;
  throw new Error(`Unknown unit type ${type}`);
}

export function isCreature(type: string): boolean {
  return type in CREATURES;
}

export const PLAYER_COLORS = ['#f2b437', '#e0473a', '#4f9be6', '#7ccf5b'];
export const PLAYER_NAMES = ['You', 'Crimson Hill', 'Blue Hollow', 'Moss Mound'];

export const DIFFICULTY = {
  easy: { gather: 0.7, firstAttack: 480, wave: 14, think: 2.0, bonus: 0 },
  normal: { gather: 1.0, firstAttack: 330, wave: 18, think: 1.2, bonus: 0 },
  hard: { gather: 1.2, firstAttack: 260, wave: 20, think: 0.8, bonus: 150 },
  expert: { gather: 1.45, firstAttack: 210, wave: 22, think: 0.6, bonus: 300 },
  nightmare: { gather: 1.8, firstAttack: 170, wave: 24, think: 0.4, bonus: 600 },
} as const;
