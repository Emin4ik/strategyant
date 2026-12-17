import {UNDER_COLS,UNDER_ROWS,ROOM_DEFS,type Chamber,type Room} from './underground.js';
import {type Game} from './engine.js';
export class UndergroundView{
 private game:Game;
 private panel:HTMLElement;private canvas:HTMLCanvasElement;private ctx:CanvasRenderingContext2D;private tile=-1;
 private cell=30;private ox=0;private oy=0;private message='Select soil adjoining a tunnel to excavate.';private lastState='';
 private $<T extends HTMLElement=HTMLElement>(id:string){return document.getElementById(id) as T;}
 constructor(game:Game){
  this.game=game;this.panel=this.$('undergroundPanel');this.canvas=this.$<HTMLCanvasElement>('undergroundMap');this.ctx=this.canvas.getContext('2d')!;
  this.$('sendDigger').onclick=()=>{const n=this.game.sendUnderground(0,1);this.report(n?'One surface worker is heading to the entrance.':'No available surface worker.');this.refresh();};
  this.$('recallDigger').onclick=()=>{this.report(this.game.recallUnderground(0)?'Worker recalled; returning through the tunnels.':'No underground worker available.');this.refresh();};
  this.$('exitUnder').onclick=()=>this.hide();this.$('layerToggle').onclick=()=>this.toggle();
  this.canvas.addEventListener('click',e=>{const b=this.canvas.getBoundingClientRect(),x=Math.floor((e.clientX-b.left-this.ox)/this.cell),y=Math.floor((e.clientY-b.top-this.oy)/this.cell);if(x<0||y<0||x>=UNDER_COLS||y>=UNDER_ROWS)return;this.tile=y*UNDER_COLS+x;this.lastState='';this.refresh();});
 }
 get active(){return !this.panel.hidden;}
 setGame(g:Game){this.game=g;this.tile=-1;this.lastState='';this.message='Select soil adjoining a tunnel to excavate.';this.hide();}
 show(){if(this.game.outcome!=='playing')return;this.panel.hidden=false;this.$('layerToggle').textContent='Surface [U]';this.$('layerToggle').setAttribute('aria-pressed','true');this.tile=this.game.underground[0].entrance;this.lastState='';this.refresh();this.draw();}
 hide(){this.panel.hidden=true;this.$('layerToggle').textContent='Underground [U]';this.$('layerToggle').setAttribute('aria-pressed','false');}
 toggle(){if(this.active)this.hide();else this.show();}
 private report(message:string){this.message=message;this.$('underNotice').textContent=message;}
 private action(name:string,caption:string,kind:string,fn:()=>void,disabled:boolean){const b=document.createElement('button');b.className='under-action';b.dataset.underAction=kind;b.disabled=disabled;const a=document.createElement('strong'),s=document.createElement('span');a.textContent=name;s.textContent=caption;b.append(a,s);b.onclick=()=>{fn();this.lastState='';this.refresh();};return b;}
 private costText(cost:Record<string,number>){return Object.entries(cost).map(([k,v])=>Math.ceil(v*this.game.faction(0).cost)+' '+k).join(' · ');}
 refresh(){
  if(!this.active)return;const g=this.game,u=g.underground[0],wallet=g.colonies[0].wallet,rates=u.rates,active=g.entities.filter(e=>e.team===0&&e.category==='unit').length+g.undergroundRoster[0].length;
  const entering=g.entities.filter(e=>e.team===0&&e.order.type==='enter').length;
  this.$('underWorkers').textContent=String(u.workers.length);this.$('underInbound').textContent=String(entering);this.$('underJobs').textContent=String(u.jobs.length);
  this.$('underArea').textContent=String(u.cells.filter(c=>c.room!==null).length);
  this.$('underFood').textContent='+'+(rates.food*(g.config.faction==='leaf'?1.4:1)).toFixed(1)+' /s';this.$('underWater').textContent='+'+rates.water.toFixed(1)+' /s';this.$('underCapacity').textContent='+'+u.bonusCap;
  const upkeep=active*(g.config.faction==='army'?1.15:1);
  this.$('underSupply').textContent=g.supplyShortage[0]>2?'CRITICAL · food or water missing':(upkeep*.072*(1-u.foodSavings)).toFixed(1)+' food/s · '+(upkeep*.036+rates.waterUse).toFixed(1)+' water/s';
  this.$('underSupply').classList.toggle('urgent',g.supplyShortage[0]>2);const queen=g.entities.find(e=>e.team===0&&e.kind==='queen');this.$('underQueen').textContent=queen?Math.round(queen.hp/queen.maxHp*100)+'%':'Lost';this.$('underQueen').classList.toggle('urgent',!queen||queen.hp<queen.maxHp*.6);
  this.$<HTMLButtonElement>('sendDigger').disabled=!g.entities.some(e=>e.team===0&&e.kind==='worker'&&e.order.type!=='enter');this.$<HTMLButtonElement>('recallDigger').disabled=!u.workers.some(w=>!w.recall);
  this.$('underNotice').textContent=this.message;
  const q=this.$('underQueue');q.replaceChildren();if(!u.jobs.length){const p=document.createElement('p');p.className='under-muted';p.textContent='No construction queued.';q.append(p);}for(const j of u.jobs.slice(0,7)){const row=document.createElement('div');row.className='under-job';const label=document.createElement('span');label.textContent=(j.kind==='dig'?'Tunnel':ROOM_DEFS[j.kind].name)+' · '+(j.worker!==null?'Working':'Waiting');const meter=document.createElement('div');meter.className='under-progress';const fill=document.createElement('i');fill.style.width=Math.max(0,100*(1-j.left/j.total))+'%';meter.append(fill);row.append(label,meter);q.append(row);}
  const tile=u.cells[this.tile],job=u.jobs.find(j=>j.cell===this.tile);
  const state=JSON.stringify([this.tile,tile,job?.kind,u.workers.length,u.jobs.length,...Object.values(wallet).map(Math.floor),g.outcome]);
  if(state===this.lastState)return;this.lastState=state;const actions=this.$('underActions');actions.replaceChildren();
  if(!tile){this.$('underTileTitle').textContent='Select a tile';this.$('underTileDetail').textContent='Pick a soil or excavated tile to see its available operations.';return;}
  this.$('underTileTitle').textContent=tile.room==='entrance'?'Colony entrance':tile.room==='tunnel'?'Excavated tunnel':tile.room?ROOM_DEFS[tile.room as Chamber].name:tile.terrain[0].toUpperCase()+tile.terrain.slice(1);
  this.$('underTileDetail').textContent=job?'Construction reserved. Cancel to recover unspent materials.':tile.room==='entrance'?'Workers enter and leave through the queen chamber on the surface.':tile.room==='tunnel'?'Build a chamber here or extend the network through adjacent soil.':tile.room?ROOM_DEFS[tile.room as Chamber].description:tile.terrain==='rock'?'Solid bedrock. Route your tunnels around it.':tile.terrain==='aquifer'?'Wet seam. Excavate and build a cistern for enhanced water production.':u.canDig(this.tile)?'Connected to the excavated colony. A worker can dig here.':'Excavate an adjoining, connected tile first.';
  if(job){actions.append(this.action('Cancel job','Refund remaining materials','cancel',()=>{if(g.cancelUnderground(0,this.tile))this.report('Construction canceled; remaining materials refunded.');},false));return;}
  if(u.canDig(this.tile)){const cost=u.digCost(this.tile,g.faction(0).cost)!;actions.append(this.action('Excavate tunnel',Object.entries(cost).map(([k,v])=>v+' '+k).join(' · '),'dig',()=>this.report(g.queueUnderground(0,this.tile,'dig')?'Excavation queued. A worker will travel to the tile.':'Not enough resources.'),!g.affordable(0,cost)));}
  if(u.canBuild(this.tile))for(const [kind,def] of Object.entries(ROOM_DEFS)){const k=kind as Chamber;actions.append(this.action(def.name,this.costText(def.cost)+' · '+def.description,k,()=>this.report(g.queueUnderground(0,this.tile,k)?def.name+' queued.':'Not enough resources.'),!g.affordable(0,g.cost(0,def.cost))));}
 }
 draw(){
  if(!this.active)return;
  const c=this.ctx,b=this.canvas.getBoundingClientRect(),ratio=Math.min(2,window.devicePixelRatio||1),w=b.width,h=b.height;if(w<2||h<2)return;
  if(this.canvas.width!==Math.round(w*ratio)||this.canvas.height!==Math.round(h*ratio)){this.canvas.width=Math.round(w*ratio);this.canvas.height=Math.round(h*ratio);}
  c.setTransform(ratio,0,0,ratio,0,0);const cell=Math.min((w-22)/UNDER_COLS,(h-22)/UNDER_ROWS);this.cell=cell;this.ox=(w-cell*UNDER_COLS)/2;this.oy=(h-cell*UNDER_ROWS)/2;
  c.fillStyle='#171911';c.fillRect(0,0,w,h);c.save();c.translate(this.ox,this.oy);
  const u=this.game.underground[0],roomColors:Record<Room,string>={entrance:'#cda66a',tunnel:'#806342',fungus:'#9fb878',cistern:'#6ca9b6',nursery:'#edc596',cache:'#d1a254'};
  const centers=(i:number)=>({x:(i%UNDER_COLS+.5)*cell,y:(Math.floor(i/UNDER_COLS)+.5)*cell});
  for(let i=0;i<u.cells.length;i++){
   const t=u.cells[i],x=(i%UNDER_COLS)*cell,y=Math.floor(i/UNDER_COLS)*cell,seed=((i*9301+49297)%233280)/233280;
   const palette=t.terrain==='rock'?'#353932':t.terrain==='clay'?'#60432e':t.terrain==='aquifer'?'#344b45':'#493c29';
   c.fillStyle=palette;c.fillRect(x+1,y+1,cell-2,cell-2);
   for(let k=0;k<6;k++){const z=((i*283+k*997)%113)/113,a=((i*43+k*629)%97)/97;c.fillStyle=t.terrain==='aquifer'?'#81b6b032':'#d1b07b21';c.beginPath();c.ellipse(x+3+z*(cell-6),y+3+a*(cell-6),Math.max(1,cell*(.025+seed*.025)),Math.max(1,cell*.02),k,0,Math.PI*2);c.fill();}
   if(t.terrain==='rock'){c.fillStyle='#6e73644d';c.beginPath();c.moveTo(x+cell*.12,y+cell*.4);c.lineTo(x+cell*.42,y+cell*.11);c.lineTo(x+cell*.82,y+cell*.3);c.lineTo(x+cell*.88,y+cell*.75);c.lineTo(x+cell*.36,y+cell*.86);c.closePath();c.fill();c.strokeStyle='#a6aa9033';c.stroke();}
   if(t.terrain==='aquifer'&&!t.room){c.strokeStyle='#92bfbe55';c.lineWidth=1.5;c.beginPath();c.moveTo(x+cell*.18,y+cell*.7);c.quadraticCurveTo(x+cell*.42,y+cell*.4,x+cell*.75,y+cell*.24);c.stroke();}
  }
  c.lineCap='round';for(let i=0;i<u.cells.length;i++){if(!u.open(i))continue;const p=centers(i);for(const n of [i%UNDER_COLS<UNDER_COLS-1?i+1:-1,i+UNDER_COLS])if(u.open(n)){const a=centers(n);c.lineWidth=cell*.69;c.strokeStyle='#2a2218';c.beginPath();c.moveTo(p.x,p.y);c.lineTo(a.x,a.y);c.stroke();c.lineWidth=cell*.46;c.strokeStyle='#64492e';c.stroke();}}
  for(let i=0;i<u.cells.length;i++){const t=u.cells[i],p=centers(i),x=p.x-cell/2,y=p.y-cell/2;if(t.room){const rr=cell*(t.room==='tunnel'?.28:.40),gradient=c.createRadialGradient(p.x-rr*.3,p.y-rr*.3,rr*.04,p.x,p.y,rr);gradient.addColorStop(0,t.room==='tunnel'?'#916c43':'#b38b5c');gradient.addColorStop(1,'#332519');c.fillStyle=gradient;c.beginPath();c.ellipse(p.x,p.y,rr,rr*.89,0,0,Math.PI*2);c.fill();if(t.room!=='tunnel'){c.strokeStyle=roomColors[t.room];c.lineWidth=2;c.stroke();c.fillStyle=roomColors[t.room];c.font='700 '+Math.max(9,Math.floor(cell*.3))+'px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText(({entrance:'↓',fungus:'✿',cistern:'◈',nursery:'✦',cache:'▤'})[t.room]||'',p.x,p.y);}}
   const j=u.jobs.find(a=>a.cell===i);if(j){c.fillStyle='#e8c57527';c.fillRect(x+2,y+2,cell-4,cell-4);c.strokeStyle='#e5bb7b';c.setLineDash([4,4]);c.lineWidth=1.5;c.strokeRect(x+3,y+3,cell-6,cell-6);c.setLineDash([]);c.fillStyle='#b59962';c.fillRect(x+5,y+cell-6,(cell-10)*(1-j.left/j.total),3);}
   if(i===this.tile){c.strokeStyle='#e6ca92';c.lineWidth=2.6;c.strokeRect(x+1.5,y+1.5,cell-3,cell-3);}
  }
  for(const a of u.workers){const x=(a.x+.5)*cell,y=(a.y+.5)*cell,rad=Math.max(2.4,cell*.085);c.save();c.translate(x,y);const next=a.path[0];if(next!==undefined)c.rotate(Math.atan2(Math.floor(next/UNDER_COLS)-a.y,next%UNDER_COLS-a.x));c.strokeStyle='#dec8a0';c.lineWidth=1.25;for(let j=-1;j<=1;j++){c.beginPath();c.moveTo(j*rad,0);c.lineTo(j*rad+rad*.5,-rad*1.7);c.moveTo(j*rad,0);c.lineTo(j*rad+rad*.5,rad*1.7);c.stroke();}c.fillStyle=a.recall?'#74c4d1':'#ffe3a4';for(let j=-1;j<=1;j++){c.beginPath();c.ellipse(j*rad*1.15,0,rad*(j===-1?1:.7),rad*.66,0,0,Math.PI*2);c.fill();}c.restore();}
  c.restore();
 }
}
