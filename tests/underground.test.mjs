import test from 'node:test';
import assert from 'node:assert/strict';
import {UndergroundColony,UNDER_COLS,UNDER_ROWS,supplyTick,ROOM_DEFS} from '../dist/underground.js';
import {Game} from '../dist/engine.js';
const wallet=()=>({food:500,plant:500,water:500,protein:500,pheromone:0});
const advance=(u,w,s)=>{let events=[];for(let i=0;i<s*20;i++)events.push(...u.tick(.05,w));return events;};
const sim=(g,s)=>{for(let i=0;i<s*20;i++)g.tick(.05);};
const index=(x,y)=>y*UNDER_COLS+x;
test('underground terrain is deterministic, biome-dependent and has a reachable aquifer',()=>{
 const a=new UndergroundColony(42,'garden'),b=new UndergroundColony(42,'garden'),d=new UndergroundColony(42,'desert');
 assert.equal(a.cells.length,UNDER_COLS*UNDER_ROWS);assert.deepEqual(a.snapshot(),b.snapshot());assert.notDeepEqual(a.cells,d.cells);
 assert.equal(a.count('tunnel'),8);assert.equal(a.count('entrance'),1);
 assert.equal(a.cells[a.entrance+2].terrain,'aquifer');assert.ok(a.canDig(a.entrance+2));
});
test('dig validation rejects disconnected, occupied, out of bounds, and bedrock',()=>{
 const u=new UndergroundColony(12),w=wallet(),rock=u.cells.findIndex(c=>c.terrain==='rock');
 for(const i of [-1,UNDER_COLS*UNDER_ROWS,u.entrance,0,rock])assert.equal(u.queueDig(i,w),false);
 const wet=u.entrance+2;assert.ok(u.queueDig(wet,w));assert.equal(u.queueDig(wet,w),false);assert.equal(u.queueRoom(wet,'cistern',w),false);
});
test('excavation consumes exact cost and waits for worker',()=>{
 const u=new UndergroundColony(10),w=wallet(),i=u.entrance+2,c=u.digCost(i);assert.ok(u.queueDig(i,w));
 assert.equal(w.plant,500-c.plant);assert.equal(w.water,500-c.water);advance(u,w,10);assert.equal(u.cells[i].room,null);assert.equal(u.jobs[0].left,u.jobs[0].total);
 u.admit(101);let e=advance(u,w,6);assert.ok(e.some(e=>e.kind==='dig'));assert.equal(u.cells[i].room,'tunnel');assert.equal(u.jobs.length,0);
});
test('no purchase with insufficient wallet; no resource underflow',()=>{
 const u=new UndergroundColony(3),w={food:0,plant:0,water:0,protein:0,pheromone:0};
 assert.equal(u.queueDig(u.entrance+2,w),false);assert.equal(u.queueRoom(u.entrance-1,'fungus',w),false);assert.deepEqual(Object.values(w),[0,0,0,0,0]);
});
test('connected excavation expands usable paths through new tunnels',()=>{
 const u=new UndergroundColony(8),w=wallet(),i=u.entrance+2;assert.equal(u.path(u.entrance,i),null);u.admit(1);u.queueDig(i,w);advance(u,w,6);assert.deepEqual(u.path(u.entrance,i),[u.entrance+1,i]);assert.ok(u.connected(i));assert.ok(u.canBuild(i));
});
test('multiple workers perform distinct queued jobs with no duplicate completion',()=>{
 const u=new UndergroundColony(8),w=wallet();u.admit(1);u.admit(2);assert.ok(u.queueRoom(u.entrance-1,'fungus',w));assert.ok(u.queueRoom(u.entrance+1,'nursery',w));
 advance(u,w,1);assert.equal(new Set(u.workers.map(w=>w.job)).size,2);const e=advance(u,w,9);assert.equal(e.filter(x=>x.type==='completed').length,2);
 assert.equal(u.count('fungus'),1);assert.equal(u.bonusCap,8);
});
test('cancel returns only unspent materials and frees job and worker',()=>{
 const u=new UndergroundColony(5),w=wallet(),i=u.entrance-1;u.admit(1);assert.ok(u.queueRoom(i,'fungus',w));advance(u,w,2);const j=u.jobs[0],before=w.plant,refund=Math.floor(j.cost.plant*j.left/j.total);assert.ok(refund>0&&refund<45);
 assert.ok(u.cancel(i,w));assert.equal(w.plant,before+refund);assert.equal(u.workers[0].job,null);assert.equal(u.cells[i].room,'tunnel');assert.equal(u.cancel(i,w),false);
});
test('recall releases active job, returns through entrance, and another worker resumes',()=>{
 const u=new UndergroundColony(5),w=wallet(),i=u.entrance-1;u.admit(1);u.queueRoom(i,'nursery',w);advance(u,w,1);assert.equal(u.jobs[0].worker,1);assert.ok(u.recall(1));assert.equal(u.jobs[0].worker,null);u.admit(2);
 const events=advance(u,w,10);assert.ok(events.some(e=>e.type==='recalled'&&e.worker===1));assert.ok(events.some(e=>e.type==='completed'&&e.worker===2));assert.equal(u.count('nursery'),1);assert.equal(u.workers.length,1);
});
test('aquifer cistern yields more water than dry cistern; fungus requires water',()=>{
 const u=new UndergroundColony(5),w=wallet();u.admit(1);u.admit(2);const wet=u.entrance+2;u.queueDig(wet,w);advance(u,w,5);u.queueRoom(wet,'cistern',w);u.queueRoom(u.entrance-1,'cistern',w);advance(u,w,9);assert.equal(u.count('cistern'),2);assert.ok(u.rates.water>1.8);assert.equal(u.rates.water,2.3);
 const a=new UndergroundColony(6),b=wallet();a.admit(3);a.queueRoom(a.entrance-1,'fungus',b);advance(a,b,6);const initial=b.food;b.water=0;advance(a,b,4);assert.equal(b.food,initial);b.water=10;advance(a,b,5);assert.ok(Math.abs(b.food-initial-10)<1e-6);assert.ok(Math.abs(b.water-9)<1e-6);
});
test('reserve caches reduce upkeep by 12 percent each, capped at 36 percent',()=>{
 const u=new UndergroundColony(7),w=wallet();for(let n=1;n<=4;n++)u.admit(n);const cells=[u.entrance-1,u.entrance+1,u.entrance-UNDER_COLS,u.entrance+UNDER_COLS];
 for(const c of cells)assert.ok(u.queueRoom(c,'cache',w));advance(u,w,6);assert.equal(u.count('cache'),4);assert.equal(u.foodSavings,.36);
});
test('underground save round-trips active jobs, paths and worker identity',()=>{
 const u=new UndergroundColony(3,'forest'),w=wallet();u.admit(9);u.queueDig(u.entrance+2,w);advance(u,w,.2);const saved=u.snapshot(),r=UndergroundColony.restore(saved),w2={...w};assert.deepEqual(r.snapshot(),saved);advance(u,w,6);advance(r,w2,6);assert.deepEqual(r.snapshot(),u.snapshot());assert.deepEqual(w2,w);assert.throws(()=>UndergroundColony.restore({...saved,cells:[]}));
});
test('supply drains balances, starts damage after fifteen seconds, and recovers',()=>{
 const w={...wallet(),food:10,water:10};let shortage=0;const r=supplyTick(w,10,0,0,1);assert.equal(r.foodRate,.72);assert.equal(r.waterRate,.36);assert.ok(Math.abs(w.food-9.28)<1e-8);
 w.food=0;let damage=0;for(let i=0;i<20;i++){const s=supplyTick(w,10,0,shortage,1);shortage=s.shortage;damage+=s.damage;}assert.ok(damage>0);assert.equal(w.food,0);w.food=100;w.water=100;for(let i=0;i<12;i++)shortage=supplyTick(w,10,0,shortage,1).shortage;assert.equal(shortage,0);
});
test('surface workers physically travel to entrance, preserve identity and population, then return',()=>{
 const g=new Game({mode:'sandbox'}),count=g.population(0),worker=g.entities.find(e=>e.team===0&&e.kind==='worker'),id=worker.id;
 assert.equal(g.sendUnderground(0,1,[id]),1);assert.equal(worker.order.type,'enter');sim(g,4);assert.equal(g.get(id),undefined);assert.ok(g.underground[0].workers.some(w=>w.id===id));assert.equal(g.population(0),count);assert.equal(g.undergroundRoster[0][0].id,id);
 assert.ok(g.recallUnderground(0,id));sim(g,2);assert.ok(g.get(id));assert.equal(g.get(id).order.type,'gather');assert.equal(g.population(0),count);assert.equal(g.underground[0].workers.length,0);
});
test('chamber capacity, save migration and active job restore integrate with host',()=>{
 const g=new Game({mode:'sandbox'});const cap=g.cap(0);g.sendUnderground(0,2);sim(g,4);
 const u=g.underground[0],p=u.entrance-1;assert.ok(g.queueUnderground(0,p,'nursery'));sim(g,1);const saved=JSON.parse(g.serialize());assert.equal(saved.version,2);const r=Game.restore(JSON.stringify(saved));assert.deepEqual(r.underground[0].snapshot(),g.underground[0].snapshot());assert.deepEqual(r.undergroundRoster,g.undergroundRoster);sim(r,10);assert.equal(r.cap(0),cap+8);
 const legacy=new Game();const s=JSON.parse(legacy.serialize());s.version=1;delete s.underground;delete s.undergroundRoster;delete s.supplyShortage;const migrated=Game.restore(JSON.stringify(s));assert.equal(migrated.underground[0].count('tunnel'),8);assert.equal(migrated.undergroundRoster[0].length,0);
});
test('AI develops underground using real workers and resource costs',()=>{
 const g=new Game({mode:'sandbox',difficulty:'easy'});sim(g,95);assert.ok(g.underground[1].workers.length>=1);assert.ok(g.underground[1].count('cistern')>=1||g.underground[1].count('fungus')>=1);assert.equal(g.underground[1].workers.length,g.undergroundRoster[1].length);
});
test('persistent supply failure damages queen symmetrically, without overdraft',()=>{
 const g=new Game();const qs=g.entities.filter(e=>e.kind==='queen');for(const u of g.entities.filter(e=>e.kind==='worker'))g.issue([u.id],{type:'hold'},u.team);
 // Disable further AI reorders to isolate supply behavior.
 g.ai=()=>{};g.undergroundAI=()=>{};
 for(const c of g.colonies){c.wallet.food=0;c.wallet.water=0;}const hp=qs.map(q=>q.hp);sim(g,20);assert.ok(qs.every((q,i)=>q.hp<hp[i]));assert.ok(g.colonies.every(c=>c.wallet.food>=0&&c.wallet.water>=0));assert.ok(g.supplyShortage.every(s=>s>=19));
});
test('damaged underground snapshots reject phantom jobs and disconnected paths',()=>{
 const u=new UndergroundColony(4),w=wallet();u.admit(3);u.queueRoom(u.entrance+1,'cache',w);advance(u,w,.1);
 let s=u.snapshot();s.jobs[0].worker=99;assert.throws(()=>UndergroundColony.restore(s),/workers/);
 s=u.snapshot();s.workers[0].path=[0];assert.throws(()=>UndergroundColony.restore(s),/workers/);
 s=u.snapshot();s.jobs[0].total=0;assert.throws(()=>UndergroundColony.restore(s),/jobs/);
});
