export type Resource = 'food'|'plant'|'protein'|'water'|'pheromone';
export type Wallet = Record<Resource, number>;
export const RESOURCES: Resource[] = ['food','plant','protein','water','pheromone'];
export const RESOURCE_LABELS = {food:'Food',plant:'Plant',protein:'Protein',water:'Water',pheromone:'Pheromones'};
export const FACTIONS = {
 black:{name:'Black Ants',color:'#9bd7a1',accent:'#536e53',desc:'Balanced foragers. Efficient workers and affordable colonies.',gather:1.22,damage:1,speed:1,hp:1,cost:.92,train:1,build:1},
 fire:{name:'Fire Ants',color:'#f68a5b',accent:'#943a2c',desc:'Venomous raiders. Fast breeding, fierce soldiers, fragile nests.',gather:1,damage:1.24,speed:1.05,hp:.88,cost:1,train:.75,build:1},
 army:{name:'Army Ants',color:'#e5c16c',accent:'#916634',desc:'Relentless swarms. Quick soldiers, higher food consumption.',gather:.96,damage:1.12,speed:1.22,hp:.95,cost:1.08,train:.8,build:1},
 carpenter:{name:'Carpenter Ants',color:'#b5a4e8',accent:'#655283',desc:'Fortified tunnels and durable majors. Slow reproduction.',gather:1,damage:1,speed:.9,hp:1.32,cost:1,train:1.22,build:1.4},
 leaf:{name:'Leafcutter Ants',color:'#c1db62',accent:'#647f35',desc:'Fungal cultivators. Thriving economy, expensive military.',gather:1.35,damage:.98,speed:1,hp:1,cost:1.16,train:1,build:1},
 weaver:{name:'Weaver Ants',color:'#6cd8d8',accent:'#357a83',desc:'Swift ambushers. Powerful ranged ants and rapid scouts.',gather:1,damage:1.08,speed:1.28,hp:.89,cost:1,train:.95,build:.85},
} as const;
export type Faction = keyof typeof FACTIONS;
export const UNITS = {
 worker:{name:'Worker',hp:42,speed:93,damage:4,range:19,radius:8,vision:145,seconds:4,cost:{food:35},desc:'Gathers resources and expands the colony.',building:'queen'},
 scout:{name:'Scout',hp:32,speed:148,damage:5,range:20,radius:7,vision:255,seconds:5,cost:{food:45,water:8},desc:'Fast explorer with long sight range.',building:'queen'},
 soldier:{name:'Soldier',hp:90,speed:93,damage:16,range:23,radius:11,vision:165,seconds:6,cost:{food:65,protein:15},desc:'Frontline melee fighter.',building:'barracks'},
 major:{name:'Major',hp:185,speed:63,damage:29,range:27,radius:15,vision:145,seconds:10,cost:{food:120,protein:35},desc:'Heavy armored shock troop.',building:'barracks'},
 spitter:{name:'Acid Spitter',hp:58,speed:80,damage:12,range:145,radius:10,vision:190,seconds:8,cost:{food:85,protein:25,water:10},desc:'Ranged support; keep behind the frontline.',building:'barracks'},
 spider:{name:'Garden Spider',hp:370,speed:72,damage:34,range:30,radius:23,vision:190,seconds:0,cost:{},desc:'Territorial predator. Attack as a group.',building:''},
} as const;
export type UnitKind = keyof typeof UNITS;
export const BUILDINGS = {
 queen:{name:"Queen's Chamber",hp:950,radius:52,cost:{},desc:'Colony center. Losing your queen ends the match.',seconds:0},
 barracks:{name:'War Chamber',hp:420,radius:37,cost:{plant:110,food:50},desc:'Trains soldiers, majors and acid spitters.',seconds:7},
 storage:{name:'Food Cache',hp:290,radius:28,cost:{plant:60},desc:'Nearby workers can deposit resources here.',seconds:4},
 farm:{name:'Fungus Farm',hp:260,radius:32,cost:{plant:100,water:20},desc:'Passively grows food.',seconds:6},
 tower:{name:'Acid Tower',hp:350,radius:25,cost:{plant:95,protein:25},desc:'Defends a large area with ranged acid.',seconds:6},
 nursery:{name:'Nursery',hp:310,radius:30,cost:{plant:85,food:65},desc:'Increases population limit by 15.',seconds:5},
 research:{name:'Research Chamber',hp:350,radius:33,cost:{plant:125,food:60},desc:'Unlocks colony-wide upgrades.',seconds:7},
} as const;
export type BuildingKind = keyof typeof BUILDINGS;
export const TECHS = {
 mandibles:{name:'Honed Mandibles',desc:'+25% attack damage',cost:{protein:75,food:90}},
 armor:{name:'Chitin Armor',desc:'+25% maximum health',cost:{plant:100,protein:60}},
 carrying:{name:'Efficient Foraging',desc:'+30% gathering speed',cost:{food:100,plant:70}},
 mobility:{name:'Swift Stride',desc:'+18% movement speed',cost:{food:90,water:45}},
} as const;
export type Tech = keyof typeof TECHS;
export const BIOMES = {garden:{name:'Fernwood Garden',desc:'Dense moss, roots and a contested clearing.',ground:'#303c2a'},forest:{name:'Autumn Forest',desc:'A woodland carpet of leaves and bark.',ground:'#493725'},desert:{name:'Dry Creek',desc:'Sparse scrub and sandy, open lanes.',ground:'#786044'}} as const;
export type Biome = keyof typeof BIOMES;
export const DIFFICULTY = {easy:.7,normal:1,hard:1.35,expert:1.6,nightmare:2} as const;
export type Difficulty = keyof typeof DIFFICULTY;
