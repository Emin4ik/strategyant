import {UndergroundColony,supplyTick,ROOM_DEFS,type Chamber,type UndergroundSnapshot} from './underground.js';
import {FACTIONS,UNITS,BUILDINGS,TECHS,DIFFICULTY,RESOURCES, type Resource,type Wallet,type Faction,type UnitKind,type BuildingKind,type Tech,type Biome,type Difficulty} from './data.js';
export const W=2200,H=1440,CELL=40,COLS=Math.ceil(W/CELL),ROWS=Math.ceil(H/CELL);
export type Point={x:number,y:number};
type Order={type:'move'|'attack'|'gather'|'attackMove'|'patrol'|'hold'|'stop'|'enter',x?:number,y?:number,target?:number,origin?:Point};
export type Entity = Point & {id:number,team:number,kind:UnitKind|BuildingKind,category:'unit'|'building',hp:number,maxHp:number,radius:number,angle:number,order:Order,path:Point[],pathKey:string,carry:number,carryType:Resource|null,returning:boolean,cooldown:number,age:number,xp:number,queue:{kind:UnitKind,remaining:number}[],buildLeft:number,rally:Point|null};
export type Node = Point & {id:number,type:Resource,amount:number,max:number,radius:number};
export type Obstacle=Point & {r:number,kind:'rock'|'root'|'log'};
type Colony={faction:Faction,wallet:Wallet,tech:Tech[],aiClock:number,raidClock:number};
export type Config={faction:Faction,enemy:Faction,biome:Biome,difficulty:Difficulty,seed:number,mode:'skirmish'|'sandbox'};
export const DEFAULT_CONFIG:Config={faction:'black',enemy:'fire',biome:'garden',difficulty:'normal',seed:18373,mode:'skirmish'};
const d=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
export function random(seed:number){let s=seed>>>0;return ()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;}}
const wallet=():Wallet=>({food:360,plant:270,protein:100,water:120,pheromone:25});
export class Game{
 config:Config; entities:Entity[]=[]; nodes:Node[]=[]; obstacles:Obstacle[]=[]; colonies:Colony[]; nextId=1; elapsed=0; outcome:'playing'|'victory'|'defeat'='playing'; notices:string[]=[]; effects:{x:number,y:number,tx:number,ty:number,ttl:number,color:string}[]=[]; explored=new Uint8Array(COLS*ROWS); visible=new Uint8Array(COLS*ROWS); fogClock=0; rng:()=>number; spiderHome:Point={x:1100,y:720};
 underground:UndergroundColony[]; undergroundRoster:Entity[][]=[[],[]]; supplyShortage=[0,0]; undergroundAiClock=35;
 private mapBlocked=new Uint8Array(COLS*ROWS);
 private spatial=new Map<string,Entity[]>();
 constructor(config:Partial<Config>={}){
  this.config={...DEFAULT_CONFIG,...config};this.rng=random(this.config.seed);this.underground=[new UndergroundColony(this.config.seed,this.config.biome),new UndergroundColony(this.config.seed^0x12345,this.config.biome)];
  this.colonies=[{faction:this.config.faction,wallet:wallet(),tech:[],aiClock:2,raidClock:40},{faction:this.config.enemy,wallet:wallet(),tech:[],aiClock:2,raidClock:38}];
  if(this.config.mode==='sandbox')for(const r of RESOURCES)this.colonies[0].wallet[r]=99999;
  this.generate();this.updateFog();
 }
 generate(){
  const starts=[{x:280,y:340},{x:W-280,y:H-340}];
  const points=[{x:650,y:275},{x:830,y:565},{x:1325,y:380},{x:1150,y:945},{x:1555,y:1160},{x:450,y:1030},{x:1810,y:410},{x:390,y:665},{x:1470,y:695}];
  for(let i=0;i<points.length;i++){const p=points[i];this.obstacles.push({...p,r:38+this.rng()*38,kind:i%3===0?'log':i%3===1?'rock':'root'});}
  for(let t=0;t<2;t++){const p=starts[t];this.spawn('queen',t,p.x,p.y);for(let j=0;j<6;j++)this.spawn('worker',t,p.x+Math.cos(j)*77,p.y+Math.sin(j)*77);for(let j=0;j<3;j++)this.spawn('soldier',t,p.x+Math.cos(j+1)*123,p.y+Math.sin(j+1)*123);this.spawn('scout',t,p.x+85,p.y-105);
   const dir=t===0?1:-1;const rs:Resource[]=['food','plant','protein','water','food'];
   for(let j=0;j<rs.length;j++){const a=j*.9-.9;this.addNode(rs[j],p.x+dir*Math.cos(a)*205,p.y+dir*Math.sin(a)*205,rs[j]==='food'?850:600);}
  }
  for(let i=0;i<22;i++){const x=220+this.rng()*(W-440),y=180+this.rng()*(H-360);
   if(starts.some(p=>d(p,{x,y})<335)||this.obstacles.some(o=>d(o,{x,y})<o.r+38)||this.nodes.some(n=>d(n,{x,y})<65))continue;
   this.addNode(RESOURCES[i%4],x,y,450+Math.floor(this.rng()*450));
  }
  this.addNode('pheromone',1100,850,380);
  this.spawn('spider',2,this.spiderHome.x,this.spiderHome.y);this.rebuildGrid();
  for(const u of this.entities.filter(e=>e.kind==='worker'))this.autoGather(u);
 }
 addNode(type:Resource,x:number,y:number,amount:number){this.nodes.push({id:this.nextId++,type,x,y,amount,max:amount,radius:25});}
 faction(team:number){return FACTIONS[this.colonies[team]?.faction??'black'];}
 def(e:Entity){return e.category==='building'?BUILDINGS[e.kind as BuildingKind]:UNITS[e.kind as UnitKind];}
 spawn(kind:UnitKind|BuildingKind,team:number,x:number,y:number,underConstruction=false){
  const category=kind in BUILDINGS?'building':'unit';const def=category==='building'?BUILDINGS[kind as BuildingKind]:UNITS[kind as UnitKind];const f=this.faction(team);
  const hp=def.hp*(team===2?1:category==='building'?f.build:f.hp)*(this.colonies[team]?.tech.includes('armor')?1.25:1);
  const e:Entity={id:this.nextId++,kind,team,x:clamp(x,20,W-20),y:clamp(y,20,H-20),category,hp:underConstruction?hp*.25:hp,maxHp:hp,radius:def.radius,angle:team===1?Math.PI:0,order:{type:'stop'},path:[],pathKey:'',carry:0,carryType:null,returning:false,cooldown:0,age:0,xp:0,queue:[],buildLeft:underConstruction?BUILDINGS[kind as BuildingKind].seconds:0,rally:null};
  this.entities.push(e);if(category==='building')this.rebuildGrid();return e;
 }
 get(id:number|undefined){return this.entities.find(e=>e.id===id&&e.hp>0);}
 population(t:number){return (this.undergroundRoster[t]?.length??0)+this.entities.filter(e=>e.team===t&&e.category==='unit').length+this.entities.filter(e=>e.team===t).reduce((sum,e)=>sum+e.queue.length,0);}
 cap(t:number){return 22+(this.underground[t]?.bonusCap??0)+this.entities.filter(e=>e.team===t&&e.kind==='nursery'&&e.buildLeft<=0).length*15;}
 cost(t:number,c:Partial<Wallet>){const out:Partial<Wallet>={};for(const r of RESOURCES)if(c[r])out[r]=Math.ceil(c[r]!*this.faction(t).cost);return out;}
 affordable(t:number,c:Partial<Wallet>){return RESOURCES.every(r=>this.colonies[t].wallet[r]>=(c[r]??0));}
 pay(t:number,c:Partial<Wallet>){if(!this.affordable(t,c))return false;for(const r of RESOURCES)this.colonies[t].wallet[r]-=c[r]??0;return true;}
 notify(s:string){this.notices.unshift(s);this.notices=this.notices.slice(0,5);}
 canPlace(t:number,k:BuildingKind,p:Point){const rad=BUILDINGS[k].radius;return k!=='queen'&&p.x>rad&&p.y>rad&&p.x<W-rad&&p.y<H-rad&&this.entities.some(e=>e.team===t&&e.category==='building'&&e.buildLeft<=0&&d(e,p)<335)&&!this.entities.some(e=>e.category==='building'&&d(e,p)<e.radius+rad+15)&&!this.obstacles.some(o=>d(o,p)<o.r+rad+10)&&!this.nodes.some(n=>n.amount>0&&d(n,p)<n.radius+rad+12);}
 build(t:number,k:BuildingKind,p:Point){if(!this.canPlace(t,k,p)){if(t===0)this.notify('Choose clear ground near your colony.');return false;}if(!this.pay(t,this.cost(t,BUILDINGS[k].cost))){if(t===0)this.notify('Insufficient resources.');return false;}this.spawn(k,t,p.x,p.y,true);if(t===0)this.notify(BUILDINGS[k].name+' under construction');return true;}
 train(t:number,b:Entity,k:UnitKind){const def=UNITS[k];if(b.team!==t||b.kind!==def.building||b.buildLeft>0||b.queue.length>=6||this.population(t)>=this.cap(t)||!this.pay(t,this.cost(t,def.cost))){if(t===0)this.notify('Cannot train: check resources, population and queue.');return false;}b.queue.push({kind:k,remaining:def.seconds*this.faction(t).train});return true;}
 research(t:number,k:Tech){const c=this.colonies[t];if(c.tech.includes(k)||!this.entities.some(e=>e.team===t&&e.kind==='research'&&e.buildLeft<=0)||!this.pay(t,this.cost(t,TECHS[k].cost)))return false;c.tech.push(k);if(k==='armor')for(const e of [...this.entities.filter(e=>e.team===t),...this.undergroundRoster[t]]){e.maxHp*=1.25;e.hp*=1.25;}if(t===0)this.notify('Evolution complete: '+TECHS[k].name);return true;}
 issue(ids:number[],order:Order,team=0){const es=ids.map(id=>this.get(id)).filter((e):e is Entity=>!!e&&e.team===team);
  const mov=es.filter(e=>e.category==='unit');
  mov.forEach((e,i)=>{if((order.type==='gather'||order.type==='enter')&&e.kind!=='worker')return;const next={...order};if((order.type==='move'||order.type==='attackMove')&&mov.length>1){const cols=Math.ceil(Math.sqrt(mov.length));next.x=(order.x??e.x)+(i%cols-(cols-1)/2)*25;next.y=(order.y??e.y)+(Math.floor(i/cols)-(Math.ceil(mov.length/cols)-1)/2)*25;}if(order.type==='patrol')next.origin={x:e.x,y:e.y};e.order=next;e.returning=false;e.path=[];e.pathKey='';});
  if(order.type==='move')for(const e of es.filter(e=>e.category==='building'))e.rally={x:order.x!,y:order.y!};
 }
 undergroundWorkFactor(t:number){return this.colonies[t].faction==='carpenter'?.7:this.colonies[t].faction==='army'?1.1:1;}
 sendUnderground(t:number,count=1,preferred?:number[]){
  if(this.outcome!=='playing'||!this.underground[t]||!Number.isInteger(count)||count<1)return 0;
  const q=this.entities.find(e=>e.team===t&&e.kind==='queen'&&e.hp>0);if(!q)return 0;
  const candidates=this.entities.filter(e=>e.team===t&&e.kind==='worker'&&e.hp>0&&e.order.type!=='enter'&&(!preferred||preferred.includes(e.id))).sort((a,b)=>d(a,q)-d(b,q)).slice(0,count);
  for(const e of candidates)this.issue([e.id],{type:'enter',target:q.id},t);
  if(t===0&&candidates.length)this.notify(candidates.length+' worker(s) heading underground');return candidates.length;
 }
 recallUnderground(t:number,id?:number){const u=this.underground[t];if(!u||this.outcome!=='playing')return false;const w=id===undefined?u.workers.find(w=>!w.recall):u.workers.find(w=>w.id===id);return !!w&&u.recall(w.id);}
 queueUnderground(t:number,i:number,kind:'dig'|Chamber){if(!this.underground[t]||this.outcome!=='playing')return false;const u=this.underground[t],w=this.colonies[t].wallet,f=this.faction(t).cost,m=this.undergroundWorkFactor(t);return kind==='dig'?u.queueDig(i,w,f,m):u.queueRoom(i,kind,w,f,m);}
 cancelUnderground(t:number,i:number){return this.outcome==='playing'&&!!this.underground[t]?.cancel(i,this.colonies[t].wallet);}
 private descend(e:Entity){
  if(!this.underground[e.team].admit(e.id))return;
  if(e.carryType&&e.carry>0)this.colonies[e.team].wallet[e.carryType]+=e.carry;
  const saved:Entity={...e,carry:0,carryType:null,returning:false,order:{type:'stop'},path:[],pathKey:''};
  this.undergroundRoster[e.team].push(saved);e.hp=0;this.entities=this.entities.filter(a=>a.id!==e.id);
 }
 private undergroundTick(dt:number){
  for(let t=0;t<2;t++){
   const u=this.underground[t],q=this.entities.find(e=>e.team===t&&e.kind==='queen'&&e.hp>0);if(!q)continue;
   const events=u.tick(dt,this.colonies[t].wallet,this.colonies[t].faction==='leaf'?1.4:1);
   for(const ev of events){if(ev.type==='recalled'){
    const w=this.undergroundRoster[t].find(e=>e.id===ev.worker);if(!w)continue;this.undergroundRoster[t]=this.undergroundRoster[t].filter(e=>e.id!==w.id);
    const a=(w.id%12)*Math.PI/6;w.x=clamp(q.x+Math.cos(a)*(q.radius+26),20,W-20);w.y=clamp(q.y+Math.sin(a)*(q.radius+26),20,H-20);w.order={type:'stop'};w.path=[];w.pathKey='';this.entities.push(w);this.autoGather(w);if(t===0)this.notify('Worker returned to surface');
   }else if(t===0)this.notify(ev.kind==='dig'?'Tunnel excavated':ROOM_DEFS[ev.kind as Chamber].name+' completed');}
   const pop=this.entities.filter(e=>e.team===t&&e.category==='unit'&&e.hp>0).length+this.undergroundRoster[t].length;
   const prev=this.supplyShortage[t],result=supplyTick(this.colonies[t].wallet,pop*(this.colonies[t].faction==='army'?1.15:1),u.foodSavings,prev,dt);this.supplyShortage[t]=result.shortage;q.hp-=result.damage;
   if(t===0&&prev<2&&result.shortage>=2)this.notify('Supplies critically low — gather food and water!');
   if(t===0&&prev>0&&result.shortage===0)this.notify('Colony supply restored');
  }
 }
 private undergroundAI(dt:number){
  this.undergroundAiClock-=dt;if(this.undergroundAiClock>0)return;this.undergroundAiClock=8;
  const t=1,u=this.underground[t],surface=this.entities.filter(e=>e.team===t&&e.kind==='worker'&&e.order.type!=='enter').length;
  if(u.workers.length+this.entities.filter(e=>e.team===t&&e.order.type==='enter').length<2&&surface>=6)this.sendUnderground(t,1);
  if(!u.workers.length||u.jobs.length>=2)return;
  const wet=u.entrance+2;
  if(u.canDig(wet)&&u.count('cistern')===0)this.queueUnderground(t,wet,'dig');
  else if(u.canBuild(wet)&&u.count('cistern')===0)this.queueUnderground(t,wet,'cistern');
  else{const tile=u.cells.findIndex((c,i)=>u.canBuild(i));if(tile>=0){if(u.count('fungus')===0)this.queueUnderground(t,tile,'fungus');else if(u.count('nursery')===0&&this.population(t)>this.cap(t)-4)this.queueUnderground(t,tile,'nursery');}}
 }
 autoGather(e:Entity){const ns=this.nodes.filter(n=>n.amount>0).sort((a,b)=>d(e,a)-d(e,b));const used=new Map<number,number>();for(const u of this.entities.filter(u=>u.team===e.team&&u.kind==='worker'&&u.id!==e.id))if(u.order.target)used.set(u.order.target,(used.get(u.order.target)??0)+1);ns.sort((a,b)=>d(e,a)+70*(used.get(a.id)??0)-d(e,b)-70*(used.get(b.id)??0));if(ns[0]){e.order={type:'gather',target:ns[0].id};e.pathKey='';}}
 rebuildGrid(){this.mapBlocked.fill(0);for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){const p={x:x*CELL+CELL/2,y:y*CELL+CELL/2};if(this.obstacles.some(o=>d(o,p)<o.r+12)||this.entities.some(e=>e.category==='building'&&e.hp>0&&d(e,p)<e.radius-3))this.mapBlocked[y*COLS+x]=1;}}
 path(start:Point,goal:Point):Point[]{
  const idx=(p:Point)=>clamp(Math.floor(p.y/CELL),0,ROWS-1)*COLS+clamp(Math.floor(p.x/CELL),0,COLS-1);
  const s=idx(start),g=idx(goal);if(s===g)return [goal];const target=this.mapBlocked[g]?this.nearestFree(g):g;
  const costs=new Float32Array(COLS*ROWS).fill(Infinity);const from=new Int32Array(COLS*ROWS).fill(-1);const open=[s];costs[s]=0;
  const heuristic=(i:number)=>Math.abs(i%COLS-target%COLS)+Math.abs(Math.floor(i/COLS)-Math.floor(target/COLS));
  let visits=0;while(open.length&&visits++<2500){let best=0;for(let j=1;j<open.length;j++)if(costs[open[j]]+heuristic(open[j])<costs[open[best]]+heuristic(open[best]))best=j;const cur=open.splice(best,1)[0];if(cur===target){const pts:Point[]=[];let p=cur;while(p!==s&&p>=0){pts.push({x:(p%COLS)*CELL+CELL/2,y:Math.floor(p/COLS)*CELL+CELL/2});p=from[p];}pts.reverse();if(!this.mapBlocked[g])pts.push(goal);return pts;}
   const x=cur%COLS,y=Math.floor(cur/COLS);for(const [nx,ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]){if(nx<0||nx>=COLS||ny<0||ny>=ROWS)continue;const ni=ny*COLS+nx;if(this.mapBlocked[ni]||costs[ni]<=costs[cur]+1)continue;costs[ni]=costs[cur]+1;from[ni]=cur;if(!open.includes(ni))open.push(ni);}
  }return [];
 }
 nearestFree(i:number){const x=i%COLS,y=Math.floor(i/COLS);for(let r=1;r<5;r++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const nx=x+dx,ny=y+dy;if(nx>=0&&nx<COLS&&ny>=0&&ny<ROWS&&!this.mapBlocked[ny*COLS+nx])return ny*COLS+nx;}return i;}
 key(x:number,y:number){return Math.floor(x/75)+','+Math.floor(y/75);}
 index(){this.spatial.clear();for(const e of this.entities){if(e.hp<=0)continue;const key=this.key(e.x,e.y);const a=this.spatial.get(key)??[];a.push(e);this.spatial.set(key,a);}}
 nearby(p:Point,r:number){const arr:Entity[]=[];for(let y=Math.floor((p.y-r)/75);y<=Math.floor((p.y+r)/75);y++)for(let x=Math.floor((p.x-r)/75);x<=Math.floor((p.x+r)/75);x++)for(const e of this.spatial.get(x+','+y)??[])if(e.hp>0&&d(e,p)<=r)arr.push(e);return arr;}
 move(e:Entity,p:Point,dt:number,stop=5){
  if(d(e,p)<=stop)return true;
  const blocked=this.obstacles.some(o=>segmentDistance(o,e,p)<o.r+e.radius+4)||this.entities.some(b=>b.category==='building'&&b.hp>0&&b.id!==e.id&&d(b,p)>b.radius+stop&&segmentDistance(b,e,p)<b.radius+e.radius+3);
  const k=Math.floor(p.x/CELL)+','+Math.floor(p.y/CELL);if(blocked&&(e.pathKey!==k||e.path.length===0)){e.path=this.path(e,p);e.pathKey=k;}if(!blocked){e.path=[];e.pathKey='';}
  let next=e.path[0]??p;if(e.path.length&&d(e,next)<12){e.path.shift();next=e.path[0]??p;}
  const dist=d(e,next);if(dist<.01)return false;let dx=(next.x-e.x)/dist,dy=(next.y-e.y)/dist;
  for(const n of this.nearby(e,38)){if(n.id===e.id||n.category!=='unit')continue;const dd=d(e,n),sep=e.radius+n.radius+3;if(dd<sep&&dd>.01){dx+=(e.x-n.x)/dd*(sep-dd)/sep*1.25;dy+=(e.y-n.y)/dd*(sep-dd)/sep*1.25;}}
  const norm=Math.hypot(dx,dy)||1;dx/=norm;dy/=norm;const def=UNITS[e.kind as UnitKind];const speed=def.speed*(e.team===2?1:this.faction(e.team).speed)*(this.colonies[e.team]?.tech.includes('mobility')?1.18:1);
  const step=Math.min(speed*dt,dist);e.angle=Math.atan2(dy,dx);
  const candidate={x:clamp(e.x+dx*step,12,W-12),y:clamp(e.y+dy*step,12,H-12)};
  const blockers=[...this.obstacles.map(o=>({...o,radius:o.r})),...this.entities.filter(b=>b.category==='building'&&b.hp>0&&d(b,p)>b.radius+stop)];
  if(!blockers.some(o=>d(o,candidate)<o.radius+e.radius*.45)){e.x=candidate.x;e.y=candidate.y;}else{e.pathKey='';const alt={x:clamp(e.x-dy*step,12,W-12),y:clamp(e.y+dx*step,12,H-12)};if(!blockers.some(o=>d(o,alt)<o.radius+e.radius*.45)){e.x=alt.x;e.y=alt.y;}}
  return d(e,p)<=stop;
 }
 enemy(e:Entity,r:number){return this.nearby(e,r).filter(a=>a.team!==e.team).sort((a,b)=>d(a,e)-d(b,e))[0];}
 hit(e:Entity,target:Entity,damage:number,range:number,dt:number,pursue=true){
  if(d(e,target)>range+target.radius){if(pursue&&e.category==='unit')this.move(e,target,dt,range+target.radius-3);return;}
  e.angle=Math.atan2(target.y-e.y,target.x-e.x);if(e.cooldown>0)return;e.cooldown=e.kind==='spitter'?1.1:e.kind==='spider'?1.3:.8;
  const f=e.team===2?1:this.faction(e.team).damage;const tech=this.colonies[e.team]?.tech.includes('mandibles')?1.25:1;target.hp-=damage*f*tech*(1+Math.min(e.xp,5)*.06);
  this.effects.push({x:e.x,y:e.y,tx:target.x,ty:target.y,ttl:.23,color:e.kind==='spitter'||e.kind==='tower'?'#b9f774':'#efa76b'});if(target.hp<=0)e.xp++;
 }
 updateUnit(e:Entity,dt:number){
  const def=UNITS[e.kind as UnitKind],o=e.order;
  if(e.team===2){const target=this.enemy(e,def.vision);if(target)this.hit(e,target,def.damage,def.range,dt);else if(d(e,this.spiderHome)>25)this.move(e,this.spiderHome,dt);return;}
  if(o.type==='enter'&&e.kind==='worker'){const q=this.get(o.target);if(!q||q.kind!=='queen'||q.team!==e.team){e.order={type:'stop'};return;}if(this.move(e,q,dt,q.radius+20))this.descend(e);return;}
  if(o.type==='gather'&&e.kind==='worker'){
   let node=this.nodes.find(n=>n.id===o.target);if(!node||node.amount<=0&&e.carry<=0){this.autoGather(e);return;}
   if(e.carry>=20||!node||node.amount<=0||e.returning){const depot=this.entities.filter(b=>b.team===e.team&&b.buildLeft<=0&&(b.kind==='queen'||b.kind==='storage')).sort((a,b)=>d(e,a)-d(e,b))[0];if(!depot)return;e.returning=true;if(this.move(e,depot,dt,depot.radius+15)){if(e.carryType)this.colonies[e.team].wallet[e.carryType]+=e.carry;e.carry=0;e.returning=false;e.carryType=null;if(!node||node.amount<=0)this.autoGather(e);}return;}
   if(this.move(e,node,dt,node.radius+6)){const n=Math.min(node.amount,20-e.carry,dt*13*this.faction(e.team).gather*(this.colonies[e.team].tech.includes('carrying')?1.3:1));e.carry+=n;node.amount-=n;e.carryType=node.type;}return;
  }
  if(o.type==='attack'){const target=this.get(o.target);if(target&&target.team!==e.team){this.hit(e,target,def.damage,def.range,dt);return;}e.order={type:'stop'};}
  const target=e.kind==='worker'?null:this.enemy(e,o.type==='hold'?def.range+40:Math.min(def.vision,180));
  if(target&&['stop','hold','attackMove','patrol'].includes(o.type)){this.hit(e,target,def.damage,def.range,dt,o.type!=='hold');return;}
  if(o.type==='move'||o.type==='attackMove'||o.type==='patrol'){if(this.move(e,{x:o.x!,y:o.y!},dt)){if(o.type==='patrol'&&o.origin){const prev={x:o.x!,y:o.y!};o.x=o.origin.x;o.y=o.origin.y;o.origin=prev;}else{e.order={type:'stop'};}}}
 }
 updateBuilding(e:Entity,dt:number){
  if(e.buildLeft>0){e.buildLeft-=dt;e.hp=Math.min(e.maxHp,e.hp+e.maxHp*.75*dt/BUILDINGS[e.kind as BuildingKind].seconds);if(e.buildLeft<=0&&e.team===0)this.notify(BUILDINGS[e.kind as BuildingKind].name+' completed');return;}
  if(e.kind==='farm')this.colonies[e.team].wallet.food+=dt*(this.colonies[e.team].faction==='leaf'?5:3);
  if(e.kind==='tower'){const target=this.enemy(e,210);if(target)this.hit(e,target,24,190,dt,false);}
  if(e.queue.length){const q=e.queue[0];q.remaining-=dt;if(q.remaining<=0){const angle=this.rng()*Math.PI*2;const u=this.spawn(q.kind,e.team,e.x+Math.cos(angle)*(e.radius+25),e.y+Math.sin(angle)*(e.radius+25));if(e.rally)this.issue([u.id],{type:'move',...e.rally},e.team);else if(u.kind==='worker')this.autoGather(u);e.queue.shift();}}
 }
 ai(dt:number){const c=this.colonies[1],factor=DIFFICULTY[this.config.difficulty];c.aiClock-=dt;c.raidClock-=dt;const base=this.entities.find(e=>e.team===1&&e.kind==='queen');if(!base)return;
  if(c.aiClock<=0){c.aiClock=3/factor;const army=this.entities.filter(e=>e.team===1&&e.category==='unit');const barracks=this.entities.find(e=>e.team===1&&e.kind==='barracks');const tryBuild=(k:BuildingKind)=>{for(let i=0;i<14;i++){const a=this.rng()*Math.PI*2,r=100+this.rng()*175;if(this.build(1,k,{x:base.x+Math.cos(a)*r,y:base.y+Math.sin(a)*r}))return true;}return false;};
   if(army.filter(e=>e.kind==='worker').length<7&&!base.queue.length)this.train(1,base,'worker');
   if(!barracks)tryBuild('barracks');else if(barracks.buildLeft<=0&&barracks.queue.length<2){const k=this.rng()<.2?'major':this.rng()<.35?'spitter':'soldier';this.train(1,barracks,k);}
   if(this.population(1)>this.cap(1)-3&&!this.entities.some(e=>e.team===1&&e.kind==='nursery'&&e.buildLeft>0))tryBuild('nursery');
   if(!this.entities.some(e=>e.team===1&&e.kind==='farm'))tryBuild('farm');
   if(this.elapsed>80&&!this.entities.some(e=>e.team===1&&e.kind==='tower'))tryBuild('tower');
   for(const u of army.filter(e=>e.kind==='worker'&&e.order.type==='stop'))this.autoGather(u);
  }
  if(c.raidClock<=0){c.raidClock=42/factor;const enemyBase=this.entities.find(e=>e.team===0&&e.kind==='queen');const force=this.entities.filter(e=>e.team===1&&e.category==='unit'&&e.kind!=='worker');if(enemyBase&&force.length>=Math.max(3,Math.floor(5/factor))){this.issue(force.map(e=>e.id),{type:'attackMove',x:enemyBase.x,y:enemyBase.y},1);this.notify('Hostile colony is mobilizing!');}}
 }
 tick(dt:number){if(this.outcome!=='playing')return;dt=Math.min(dt,.1);this.elapsed+=dt;this.index();this.ai(dt);this.undergroundAI(dt);for(const e of [...this.entities]){if(e.hp<=0)continue;e.age+=dt;e.cooldown=Math.max(0,e.cooldown-dt);if(e.category==='building')this.updateBuilding(e,dt);else this.updateUnit(e,dt);}
  this.undergroundTick(dt);
  const dead=this.entities.filter(e=>e.hp<=0);for(const e of dead){if(e.kind==='queen')this.outcome=e.team===0?'defeat':'victory';if(e.kind==='spider')this.addNode('protein',e.x,e.y,450);}
  this.entities=this.entities.filter(e=>e.hp>0);if(dead.some(e=>e.category==='building'))this.rebuildGrid();this.effects=this.effects.filter(e=>(e.ttl-=dt)>0);this.fogClock-=dt;if(this.fogClock<=0){this.fogClock=.18;this.updateFog();}
 }
 updateFog(){this.visible.fill(0);for(const e of this.entities.filter(e=>e.team===0)){const r=e.category==='building'?215:UNITS[e.kind as UnitKind].vision;for(let y=Math.max(0,Math.floor((e.y-r)/CELL));y<=Math.min(ROWS-1,Math.floor((e.y+r)/CELL));y++)for(let x=Math.max(0,Math.floor((e.x-r)/CELL));x<=Math.min(COLS-1,Math.floor((e.x+r)/CELL));x++)if(d(e,{x:x*CELL+20,y:y*CELL+20})<r){const i=y*COLS+x;this.visible[i]=this.explored[i]=1;}}}
 cell(p:Point){return clamp(Math.floor(p.y/CELL),0,ROWS-1)*COLS+clamp(Math.floor(p.x/CELL),0,COLS-1);}
 seen(p:Point){return !!this.explored[this.cell(p)];} canSee(p:Point){return !!this.visible[this.cell(p)];}
 serialize(){return JSON.stringify({version:2,underground:this.underground.map(u=>u.snapshot()),undergroundRoster:this.undergroundRoster,supplyShortage:this.supplyShortage,undergroundAiClock:this.undergroundAiClock,config:this.config,entities:this.entities,nodes:this.nodes,obstacles:this.obstacles,colonies:this.colonies,nextId:this.nextId,elapsed:this.elapsed,outcome:this.outcome,explored:Array.from(this.explored),spiderHome:this.spiderHome});}
 static restore(raw:string){const s=JSON.parse(raw);if((s.version!==1&&s.version!==2)||!Array.isArray(s.entities)||!Array.isArray(s.nodes)||!Array.isArray(s.colonies)||s.explored?.length!==COLS*ROWS)throw Error('Unsupported or invalid save');const g=new Game(s.config);for(const k of ['entities','nodes','obstacles','colonies','nextId','elapsed','outcome','spiderHome'] as const)(g as any)[k]=s[k];if(s.version===2){if(!Array.isArray(s.underground)||s.underground.length!==2||!Array.isArray(s.undergroundRoster)||s.undergroundRoster.length!==2||!Array.isArray(s.supplyShortage)||s.supplyShortage.length!==2||s.supplyShortage.some((a:number)=>!Number.isFinite(a)||a<0)||!Number.isFinite(s.undergroundAiClock))throw Error('Invalid colony save');g.underground=s.underground.map((a:UndergroundSnapshot)=>UndergroundColony.restore(a));g.undergroundRoster=s.undergroundRoster;g.supplyShortage=s.supplyShortage;g.undergroundAiClock=s.undergroundAiClock;
 for(let t=0;t<2;t++){const ids=g.underground[t].workers.map(w=>w.id).sort((a,b)=>a-b),roster=g.undergroundRoster[t];if(!Array.isArray(roster)||roster.some(w=>w.team!==t||w.kind!=='worker'||g.entities.some(e=>e.id===w.id))||JSON.stringify(ids)!==JSON.stringify(roster.map(w=>w.id).sort((a,b)=>a-b)))throw Error('Invalid underground roster');}
 }g.explored=Uint8Array.from(s.explored);g.rebuildGrid();g.updateFog();return g;}
}
function segmentDistance(p:Point,a:Point,b:Point){const dx=b.x-a.x,dy=b.y-a.y;const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}
