/**
 * Portable underground colony simulation. No dependency on rendering or either
 * surface engine; a host supplies a mutable food/plant/water/protein wallet,
 * worker identities, faction modifiers and simulation seconds.
 */
export type Soil='soil'|'clay'|'rock'|'aquifer';
export type Room='entrance'|'tunnel'|'fungus'|'cistern'|'nursery'|'cache';
export type Chamber=Exclude<Room,'entrance'|'tunnel'>;
export type UndergroundWallet={food:number;plant:number;water:number;protein:number};
type Cost=Partial<UndergroundWallet>;
export type UndergroundCell={terrain:Soil;room:Room|null};
export type UndergroundJob={id:number;cell:number;kind:'dig'|Chamber;total:number;left:number;cost:Cost;worker:number|null};
export type UndergroundWorker={id:number;cell:number;x:number;y:number;path:number[];job:number|null;recall:boolean};
export type UnderEvent={type:'completed'|'recalled';worker?:number;cell?:number;kind?:UndergroundJob['kind']};
export const UNDER_COLS=15, UNDER_ROWS=11;
export const ROOM_DEFS={
 fungus:{name:'Fungus garden',cost:{plant:45,water:14},work:5,description:'Produces 2 food/s while supplied with water.'},
 cistern:{name:'Water cistern',cost:{plant:35,protein:8},work:5,description:'Collects water: 1.8/s on aquifers, 0.5/s elsewhere.'},
 nursery:{name:'Brood chamber',cost:{plant:65,food:40},work:7,description:'Adds 8 colony population capacity.'},
 cache:{name:'Food reserve',cost:{plant:35,food:15},work:4,description:'Reduces colony food upkeep by 12%, capped at 36%.'}
} as const;
export type UndergroundSnapshot={version:1;seed:number;biome:string;cells:UndergroundCell[];jobs:UndergroundJob[];workers:UndergroundWorker[];nextJob:number};
const size=UNDER_COLS*UNDER_ROWS;
const valid=(i:number)=>Number.isInteger(i)&&i>=0&&i<size;
const cx=(i:number)=>i%UNDER_COLS;
const cy=(i:number)=>Math.floor(i/UNDER_COLS);
const at=(x:number,y:number)=>y*UNDER_COLS+x;
const rng=(seed:number)=>{let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;}};
const copy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
function has(w:UndergroundWallet,c:Cost){return Object.entries(c).every(([k,v])=>Number.isFinite(v)&&v>=0&&w[k as keyof UndergroundWallet]>=v);}
function pay(w:UndergroundWallet,c:Cost){if(!has(w,c))return false;for(const [k,v] of Object.entries(c))w[k as keyof UndergroundWallet]-=v;return true;}
function priced(c:Cost,m:number):Cost{return Object.fromEntries(Object.entries(c).map(([k,v])=>[k,Math.ceil(v*m)]));}
function neighbors(i:number){const x=cx(i),y=cy(i),a:number[]=[];if(x>0)a.push(i-1);if(x<UNDER_COLS-1)a.push(i+1);if(y>0)a.push(i-UNDER_COLS);if(y<UNDER_ROWS-1)a.push(i+UNDER_COLS);return a;}
export class UndergroundColony{
 readonly entrance=at(7,5);
 readonly seed:number;readonly biome:string;
 cells:UndergroundCell[]=[];jobs:UndergroundJob[]=[];workers:UndergroundWorker[]=[];nextJob=1;
 constructor(seed=1,biome='garden'){
  this.seed=seed;this.biome=biome;const rand=rng(seed^0xa3a3d17);
  for(let i=0;i<size;i++){const dx=cx(i)-7,dy=cy(i)-5,z=rand(),near=Math.abs(dx)+Math.abs(dy)<=3;
   const rock=biome==='desert'?.23:biome==='forest'?.19:.14,aquifer=biome==='desert'?.04:biome==='forest'?.12:.1;
   const terrain:Soil=!near&&z<rock?'rock':z<rock+aquifer?'aquifer':z<.48?'clay':'soil';
   this.cells.push({terrain,room:Math.abs(dx)<=1&&Math.abs(dy)<=1?'tunnel':null});}
  this.cells[this.entrance]={terrain:'soil',room:'entrance'};
  // Guaranteed wet seam adjoining the initial colony: meaningful choice on every seed.
  this.cells[at(9,5)]={terrain:'aquifer',room:null};
 }
 open(i:number){return valid(i)&&this.cells[i].room!==null;}
 path(start:number,goal:number):number[]|null{
  if(!this.open(start)||!this.open(goal))return null;if(start===goal)return [];
  const pred=new Int16Array(size).fill(-1),queue=[start];pred[start]=start;
  for(let k=0;k<queue.length;k++){const a=queue[k];for(const n of neighbors(a)){if(!this.open(n)||pred[n]!==-1)continue;pred[n]=a;if(n===goal){const out:number[]=[];let p=n;while(p!==start){out.push(p);p=pred[p];}return out.reverse();}queue.push(n);}}
  return null;
 }
 connected(i:number){return this.path(this.entrance,i)!==null;}
 count(room:Room){return this.cells.filter(c=>c.room===room).length;}
 get bonusCap(){return this.count('nursery')*8;}
 get foodSavings(){return Math.min(.36,this.count('cache')*.12);}
 get rates(){return {food:this.count('fungus')*2,water:this.cells.reduce((n,c)=>n+(c.room==='cistern'?(c.terrain==='aquifer'?1.8:.5):0),0),waterUse:this.count('fungus')*.2};}
 digCost(i:number,m=1):Cost|null{if(!valid(i)||this.cells[i].terrain==='rock')return null;const soil=this.cells[i].terrain;return priced(soil==='clay'?{plant:12,water:5}:soil==='aquifer'?{plant:10,water:3}:{plant:8,water:2},m);}
 canDig(i:number){return valid(i)&&!this.open(i)&&this.cells[i].terrain!=='rock'&&!this.jobs.some(j=>j.cell===i)&&neighbors(i).some(n=>this.connected(n));}
 canBuild(i:number){return this.open(i)&&this.cells[i].room==='tunnel'&&this.connected(i)&&!this.jobs.some(j=>j.cell===i);}
 queueDig(i:number,w:UndergroundWallet,costFactor=1,workFactor=1){
  if(!this.canDig(i))return false;const c=this.digCost(i,costFactor)!;if(!pay(w,c))return false;
  const total=(this.cells[i].terrain==='clay'?4.6:this.cells[i].terrain==='aquifer'?3.5:2.8)*workFactor;
  this.jobs.push({id:this.nextJob++,cell:i,kind:'dig',total,left:total,cost:c,worker:null});return true;
 }
 queueRoom(i:number,kind:Chamber,w:UndergroundWallet,costFactor=1,workFactor=1){
  if(!this.canBuild(i)||!(kind in ROOM_DEFS))return false;const def=ROOM_DEFS[kind],c=priced(def.cost,costFactor);if(!pay(w,c))return false;
  const total=def.work*workFactor;this.jobs.push({id:this.nextJob++,cell:i,kind,total,left:total,cost:c,worker:null});return true;
 }
 cancel(i:number,w:UndergroundWallet){
  const j=this.jobs.find(a=>a.cell===i);if(!j)return false;const fraction=j.left/j.total;
  for(const [k,v] of Object.entries(j.cost))w[k as keyof UndergroundWallet]+=Math.floor(v*Math.max(0,Math.min(1,fraction)));
  for(const worker of this.workers)if(worker.job===j.id){worker.job=null;worker.path=[];worker.x=cx(worker.cell);worker.y=cy(worker.cell);}
  this.jobs=this.jobs.filter(a=>a.id!==j.id);return true;
 }
 admit(id:number){if(!Number.isSafeInteger(id)||id<1||this.workers.some(w=>w.id===id))return false;this.workers.push({id,cell:this.entrance,x:cx(this.entrance),y:cy(this.entrance),path:[],job:null,recall:false});return true;}
 recall(id:number){const w=this.workers.find(a=>a.id===id);if(!w||w.recall)return false;const j=this.jobs.find(a=>a.id===w.job);if(j)j.worker=null;w.job=null;w.recall=true;w.path=this.path(w.cell,this.entrance)??[];w.x=cx(w.cell);w.y=cy(w.cell);return true;}
 private route(job:UndergroundJob,worker:UndergroundWorker){
  const goals=job.kind==='dig'?neighbors(job.cell).filter(i=>this.open(i)):[job.cell];
  let best:number[]|null=null;for(const goal of goals){const p=this.path(worker.cell,goal);if(p!==null&&(best===null||p.length<best.length))best=p;}return best;
 }
 private advance(w:UndergroundWorker,dt:number){let remaining=dt;while(w.path.length&&remaining>0){const next=w.path[0],dx=cx(next)-w.x,dy=cy(next)-w.y,dist=Math.hypot(dx,dy),seconds=dist/3.4;if(seconds<=remaining+1e-8){w.x=cx(next);w.y=cy(next);w.cell=next;w.path.shift();remaining-=seconds;}else{w.x+=dx/dist*remaining*3.4;w.y+=dy/dist*remaining*3.4;return 0;}}return remaining;}
 tick(dt:number,wallet:UndergroundWallet,fungusMultiplier=1):UnderEvent[]{
  if(!Number.isFinite(dt)||dt<=0)return [];dt=Math.min(.25,dt);const events:UnderEvent[]=[];
  for(const w of this.workers){
   if(w.recall){this.advance(w,dt);if(!w.path.length&&w.cell===this.entrance)events.push({type:'recalled',worker:w.id});continue;}
   if(w.job===null){for(const j of this.jobs){if(j.worker!==null)continue;const p=this.route(j,w);if(p===null)continue;j.worker=w.id;w.job=j.id;w.path=p;break;}}
   const j=this.jobs.find(a=>a.id===w.job);if(!j)continue;
   const left=this.advance(w,dt);if(w.path.length)continue;j.left=Math.max(0,j.left-left);
   if(j.left<=1e-8){this.cells[j.cell].room=j.kind==='dig'?'tunnel':j.kind;this.jobs=this.jobs.filter(a=>a.id!==j.id);w.job=null;events.push({type:'completed',cell:j.cell,kind:j.kind,worker:w.id});}
  }
  this.workers=this.workers.filter(w=>!events.some(e=>e.type==='recalled'&&e.worker===w.id));
  const r=this.rates;wallet.water+=r.water*dt;const used=r.waterUse*dt,eff=used>0?Math.min(1,wallet.water/used):1;wallet.water=Math.max(0,wallet.water-used);wallet.food+=r.food*eff*dt*fungusMultiplier;
  return events;
 }
 snapshot():UndergroundSnapshot{return copy({version:1,seed:this.seed,biome:this.biome,cells:this.cells,jobs:this.jobs,workers:this.workers,nextJob:this.nextJob});}
 static restore(s:UndergroundSnapshot){
  if(!s||s.version!==1||!Number.isSafeInteger(s.seed)||!Array.isArray(s.cells)||s.cells.length!==size||!Array.isArray(s.jobs)||!Array.isArray(s.workers)||!Number.isSafeInteger(s.nextJob))throw Error('Invalid underground save.');
  const u=new UndergroundColony(s.seed,s.biome);u.cells=copy(s.cells);u.jobs=copy(s.jobs);u.workers=copy(s.workers);u.nextJob=s.nextJob;
  if(u.cells[u.entrance]?.room!=='entrance'||u.count('entrance')!==1||u.cells.some((c,i)=>!c||!['soil','clay','rock','aquifer'].includes(c.terrain)||!(c.room===null||['entrance','tunnel','fungus','cistern','nursery','cache'].includes(c.room))||(c.room!==null&&(!u.connected(i)||c.terrain==='rock'))))throw Error('Invalid underground topology.');
  if(new Set(u.jobs.map(j=>j.cell)).size!==u.jobs.length||new Set(u.jobs.map(j=>j.id)).size!==u.jobs.length||u.jobs.some(j=>!valid(j.cell)||!Number.isSafeInteger(j.id)||j.id<1||j.id>=u.nextJob||!Number.isFinite(j.total)||j.total<=0||!Number.isFinite(j.left)||j.left<=0||j.left>j.total||!(j.kind==='dig'||j.kind in ROOM_DEFS)||!j.cost||Object.entries(j.cost).some(([k,v])=>!['food','plant','water','protein'].includes(k)||!Number.isFinite(v)||v<0)|| (j.kind==='dig'?(u.open(j.cell)||u.cells[j.cell].terrain==='rock'||!neighbors(j.cell).some(n=>u.open(n))):u.cells[j.cell].room!=='tunnel')))throw Error('Invalid underground jobs.');
  if(new Set(u.workers.map(w=>w.id)).size!==u.workers.length||u.workers.some(w=>!Number.isSafeInteger(w.id)||w.id<1||!u.open(w.cell)||!Array.isArray(w.path)||w.path.some((p,i)=>!u.open(p)||!neighbors(i?w.path[i-1]:w.cell).includes(p))||!Number.isFinite(w.x)||!Number.isFinite(w.y)||Math.hypot(w.x-cx(w.cell),w.y-cy(w.cell))>1.00001||typeof w.recall!=='boolean'||(w.recall&&w.job!==null)||(w.job!==null&&!u.jobs.some(j=>j.id===w.job&&j.worker===w.id)))||u.jobs.some(j=>j.worker!==null&&!u.workers.some(w=>w.id===j.worker&&w.job===j.id)))throw Error('Invalid underground workers.');
  return u;
 }
}
/** A symmetric supply model: zero balances never become negative. */
export function supplyTick(wallet:UndergroundWallet,population:number,foodSavings:number,shortage:number,dt:number){
 population=Number.isFinite(population)?Math.max(0,population):0;dt=Number.isFinite(dt)?Math.max(0,dt):0;foodSavings=Number.isFinite(foodSavings)?foodSavings:0;shortage=Number.isFinite(shortage)?Math.max(0,shortage):0;
 const foodRate=population*.072*(1-Math.min(.36,Math.max(0,foodSavings))),waterRate=population*.036;
 const foodDemand=foodRate*dt,waterDemand=waterRate*dt,missing=wallet.food+1e-8<foodDemand||wallet.water+1e-8<waterDemand;
 wallet.food=Math.max(0,wallet.food-foodDemand);wallet.water=Math.max(0,wallet.water-waterDemand);
 const next=missing?shortage+dt:Math.max(0,shortage-dt*2);
 return {foodRate,waterRate,shortage:next,damage:next>15?Math.min(6,1+(next-15)*.12)*dt:0};
}
