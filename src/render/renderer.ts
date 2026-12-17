import { BUILDINGS, FACTIONS, isCreature, unitDef } from '../sim/data';
import { TILE, T_GRASS, T_PEBBLE, T_ROOT, T_WATER } from '../sim/map';
import type { Building, GameEvent, ResourceNode, Unit } from '../sim/types';
import { NATURE } from '../sim/types';
import type { World } from '../sim/world';
import { drawAnt, drawBuilding, drawCreature, drawNode, type Palette } from './art';
import { paintTerrainChunk } from './terrain';

export interface Camera {
  x: number; // world px at screen centre
  y: number;
  zoom: number;
}

export interface Overlay {
  selected: Set<number>;
  hoverId: number;
  dragBox: { x0: number; y0: number; x1: number; y1: number } | null;
  ghost: { type: string; tx: number; ty: number; ok: boolean } | null;
  abilityTarget: { x: number; y: number; r: number } | null;
  pings: { x: number; y: number; t: number; color: string }[];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  text?: string;
}

const CHUNK = 16; // tiles per terrain chunk


function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return typeof c.getContext === 'function' && c.getContext('2d') ? c : null;
}

export class Renderer {
  private chunks = new Map<number, HTMLCanvasElement | null>();
  private fogCanvas: HTMLCanvasElement | null = null;
  private fogImg: ImageData | null = null;
  private particles: Particle[] = [];
  private prev = new Map<number, { x: number; y: number }>();
  /** Fading footprints left by moving ants. */
  private trail: { x: number; y: number; t: number; c: string }[] = [];
  private trailClock = 0;
  /** Pollen by day, fireflies by night; positions are fractions of the view. */
  private motes: { fx: number; fy: number; vx: number; vy: number; ph: number }[] = [];
  time = 0;

  constructor(public world: World, public viewer: number) {}

  setWorld(world: World) {
    this.world = world;
    this.chunks.clear();
    this.fogCanvas = null;
    this.fogImg = null;
    this.prev.clear();
    this.particles.length = 0;
    this.trail.length = 0;
  }

  /** Call before each simulation step so frames can interpolate. */
  snapshot() {
    this.prev.clear();
    for (const u of this.world.units) if (!u.dead) this.prev.set(u.id, { x: u.x, y: u.y });
  }

  palette(owner: number): Palette {
    const p = this.world.players[owner];
    if (!p) return { body: '#555', shade: '#222', accent: '#999', team: '#999' };
    const f = FACTIONS[p.faction];
    return { body: f.body, shade: f.shade, accent: f.accent, team: p.color };
  }

  handleEvents(events: GameEvent[]) {
    const w = this.world;
    for (const e of events) {
      if (e.type === 'hit') {
        if (!w.isVisibleTo(this.viewer, e.x, e.y) && !w.revealAll) continue;
        const col = e.subtype === 'acid' ? '#b6e04a' : e.subtype === 'silk' ? '#f4f1e6' : e.subtype === 'venom' ? '#ff8a2a' : '#f3e2b0';
        for (let i = 0; i < 3; i++) this.spawn(e.x, e.y, col, 0.35, 1.5 + Math.random() * 1.5, 60);
      } else if (e.type === 'death') {
        if (!w.isVisibleTo(this.viewer, e.x, e.y) && !w.revealAll) continue;
        const big = e.subtype === 'building';
        for (let i = 0; i < (big ? 26 : 9); i++) this.spawn(e.x, e.y, big ? '#6b4a2e' : '#3a2a1c', big ? 1.2 : 0.7, big ? 4 : 2.5, big ? 90 : 50);
      } else if (e.type === 'ability') {
        this.particles.push({ x: e.x, y: e.y, vx: 0, vy: -20, life: 1.8, max: 1.8, color: '#f2b437', size: 16, text: e.text });
        for (let i = 0; i < 20; i++) this.spawn(e.x, e.y, '#f2b437', 0.9, 2.5, 120);
      } else if (e.type === 'gather' && e.owner === this.viewer) {
        this.particles.push({ x: e.x, y: e.y - 10, vx: 0, vy: -18, life: 0.9, max: 0.9, color: '#e8dcb5', size: 11, text: '+' });
      }
    }
  }

  private spawn(x: number, y: number, color: string, life: number, size: number, speed: number) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color, size });
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }

  // ------------------------------------------------------------ terrain

  private chunk(cx: number, cy: number): HTMLCanvasElement | null {
    const key = cy * 1000 + cx;
    if (this.chunks.has(key)) return this.chunks.get(key)!;
    const size = CHUNK * TILE;
    const c = makeCanvas(size, size);
    this.chunks.set(key, c);
    if (!c) return null;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    this.paintChunk(ctx, cx, cy);
    return c;
  }

  private paintChunk(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
    paintTerrainChunk(ctx, this.world.map, cx, cy, CHUNK);
  }

  // ------------------------------------------------------------ fog

  private updateFog() {
    const m = this.world.map;
    if (!this.fogCanvas) {
      this.fogCanvas = makeCanvas(m.w, m.h);
      const ctx = this.fogCanvas?.getContext('2d');
      this.fogImg = ctx ? ctx.createImageData(m.w, m.h) : null;
    }
    if (!this.fogCanvas || !this.fogImg) return;
    const fog = this.world.fog[this.viewer];
    const d = this.fogImg.data;
    for (let i = 0; i < m.w * m.h; i++) {
      const a = this.world.revealAll ? 0 : fog.vis[i] ? 0 : fog.explored[i] ? 120 : 245;
      d[i * 4] = 8;
      d[i * 4 + 1] = 6;
      d[i * 4 + 2] = 4;
      d[i * 4 + 3] = a;
    }
    this.fogCanvas.getContext('2d')!.putImageData(this.fogImg, 0, 0);
  }

  // ------------------------------------------------------------ main draw

  draw(ctx: CanvasRenderingContext2D, cam: Camera, vw: number, vh: number, alpha: number, dt: number, ov: Overlay) {
    this.time += dt;
    const w = this.world;
    const m = w.map;
    ctx.save();
    ctx.fillStyle = '#120d08';
    ctx.fillRect(0, 0, vw, vh);
    ctx.translate(vw / 2, vh / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    const left = cam.x - vw / 2 / cam.zoom;
    const top = cam.y - vh / 2 / cam.zoom;
    const right = cam.x + vw / 2 / cam.zoom;
    const bottom = cam.y + vh / 2 / cam.zoom;
    const inView = (x: number, y: number, r: number) => x + r > left && x - r < right && y + r > top && y - r < bottom;

    // Terrain chunks
    const csz = CHUNK * TILE;
    const nx = Math.ceil(m.w / CHUNK);
    const ny = Math.ceil(m.h / CHUNK);
    for (let cy = Math.max(0, Math.floor(top / csz)); cy <= Math.min(ny - 1, Math.floor(bottom / csz)); cy++) {
      for (let cx = Math.max(0, Math.floor(left / csz)); cx <= Math.min(nx - 1, Math.floor(right / csz)); cx++) {
        const c = this.chunk(cx, cy);
        if (c) ctx.drawImage(c, cx * csz, cy * csz);
        else {
          ctx.fillStyle = '#5c4630';
          ctx.fillRect(cx * csz, cy * csz, csz, csz);
        }
      }
    }
    const viewer = this.viewer;
    const reveal = w.revealAll;
    const explored = (x: number, y: number) => reveal || w.isExplored(viewer, x, y);
    const visible = (x: number, y: number) => reveal || w.isVisibleTo(viewer, x, y);

    // Territory rings for own chambers
    // Resource nodes
    for (const n of w.nodes) {
      if (n.dead || !inView(n.x, n.y, n.radius + 10) || !explored(n.x, n.y)) continue;
      this.drawNodeAt(ctx, n, ov);
    }
    // Buildings
    const t = this.time;
    for (const b of w.buildings) {
      if (b.dead || !inView(b.x, b.y, b.radius + 40)) continue;
      const seen = reveal || b.owner === viewer || (b.seenBy & (1 << viewer)) !== 0;
      if (!seen || !explored(b.x, b.y)) continue;
      const h = (b.size * TILE) / 2;
      ctx.save();
      ctx.translate(b.x, b.y);
      if (ov.selected.has(b.id)) {
        ctx.strokeStyle = '#f7e08a';
        ctx.lineWidth = 2 / cam.zoom + 1;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(-h - 3, -h - 3, h * 2 + 6, h * 2 + 6);
        ctx.setLineDash([]);
      }
      const color = w.players[b.owner]?.color ?? '#888';
      drawBuilding(ctx, b.type, h, color, b.built, b.progress, t);
      if (!visible(b.x, b.y)) {
        ctx.fillStyle = 'rgba(10,8,5,0.35)';
        ctx.fillRect(-h, -h, h * 2, h * 2);
      }
      ctx.restore();
      if (visible(b.x, b.y)) this.bars(ctx, b, b.x, b.y - h - 8, h * 1.6, ov.selected.has(b.id) || ov.hoverId === b.id);
    }
    // Rally points for selected own buildings
    for (const id of ov.selected) {
      const b = w.byId.get(id);
      if (b && b.kind === 'building' && b.owner === viewer && b.hasRally) {
        ctx.strokeStyle = 'rgba(242,180,55,0.6)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.rallyX, b.rallyY);
        ctx.stroke();
        ctx.setLineDash([]);
        this.flag(ctx, b.rallyX, b.rallyY, '#f2b437');
      }
    }
    // Units: ground first, flyers last
    const drawList: Unit[] = [];
    for (const u of w.units) {
      if (u.dead) continue;
      if (!inView(u.x, u.y, 60)) continue;
      if (u.owner !== viewer && !visible(u.x, u.y)) continue;
      drawList.push(u);
    }
    drawList.sort((a, b) => Number(a.flying) - Number(b.flying) || a.y - b.y);
    this.drawTrails(ctx, drawList, dt);
    for (const u of drawList) this.drawUnit(ctx, u, alpha, ov, cam);

    // Waypoint lines for selected own units
    ctx.lineWidth = 1.5 / cam.zoom;
    for (const id of ov.selected) {
      const u = w.byId.get(id);
      if (!u || u.kind !== 'unit' || u.owner !== viewer) continue;
      const pts: { x: number; y: number; c: string }[] = [];
      const orderColor = (ty: string) => (ty === 'attack' || ty === 'attackMove' ? '#e0473a' : ty === 'gather' || ty === 'return' ? '#7ccf5b' : ty === 'build' ? '#c9a25a' : ty === 'patrol' ? '#4f9be6' : '#e8dcb5');
      if (u.order.type !== 'idle' && u.order.type !== 'hold') pts.push({ x: u.order.x, y: u.order.y, c: orderColor(u.order.type) });
      for (const q of u.queue) pts.push({ x: q.x, y: q.y, c: orderColor(q.type) });
      let px = u.x, py = u.y;
      for (const p of pts) {
        ctx.strokeStyle = p.c;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        px = p.x;
        py = p.y;
      }
    }

    // Projectiles
    for (const p of w.projectiles) {
      if (!p.active || !inView(p.x, p.y, 10) || !visible(p.x, p.y)) continue;
      const col = p.kind === 'acid' ? '#b6e04a' : p.kind === 'silk' ? '#f4f1e6' : '#ff8a2a';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.splash ? 5 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.splash ? 9 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      ctx.globalAlpha = Math.min(1, p.life / p.max * 1.5);
      if (p.text) {
        ctx.fillStyle = p.color;
        ctx.font = `bold ${p.size}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(p.text, p.x, p.y);
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;

    // Placement ghost
    if (ov.ghost) {
      const def = BUILDINGS[ov.ghost.type];
      const s = def.size * TILE;
      const gx = ov.ghost.tx * TILE;
      const gy = ov.ghost.ty * TILE;
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.translate(gx + s / 2, gy + s / 2);
      drawBuilding(ctx, ov.ghost.type, s / 2, w.players[viewer].color, true, 1, t);
      ctx.restore();
      ctx.fillStyle = ov.ghost.ok ? 'rgba(124,207,91,0.25)' : 'rgba(224,71,58,0.35)';
      ctx.fillRect(gx, gy, s, s);
      ctx.strokeStyle = ov.ghost.ok ? '#7ccf5b' : '#e0473a';
      ctx.lineWidth = 2 / cam.zoom;
      ctx.strokeRect(gx, gy, s, s);
      if (def.attack || def.healAura || def.slowAura) {
        const r = def.attack?.range ?? def.healAura?.range ?? def.slowAura?.range ?? 0;
        ctx.beginPath();
        ctx.arc(gx + s / 2, gy + s / 2, r, 0, Math.PI * 2);
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (ov.abilityTarget) {
      ctx.strokeStyle = '#f2b437';
      ctx.lineWidth = 2 / cam.zoom;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(ov.abilityTarget.x, ov.abilityTarget.y, ov.abilityTarget.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Command pings: a ring that shrinks onto the spot, four arrows closing
    // in, and a cross for attack orders.
    for (const p of ov.pings) {
      const k = Math.min(1, p.t / 0.6);
      const fade = Math.max(0, 1 - k);
      const lw = 2.2 / cam.zoom;
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;
      ctx.lineWidth = lw;
      ctx.globalAlpha = fade;
      const r = (22 - k * 12) / Math.max(0.7, cam.zoom);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const cx = Math.cos(a), cy = Math.sin(a);
        const tipX = p.x + cx * (r + 2 / cam.zoom);
        const tipY = p.y + cy * (r + 2 / cam.zoom) * 0.7;
        const len = 8 / cam.zoom, half = 4 / cam.zoom;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX + cx * len - cy * half, tipY + (cy * len + cx * half) * 0.7);
        ctx.lineTo(tipX + cx * len + cy * half, tipY + (cy * len - cx * half) * 0.7);
        ctx.closePath();
        ctx.fill();
      }
      if (p.color === '#e0473a') {
        const c = 6 / cam.zoom;
        ctx.beginPath();
        ctx.moveTo(p.x - c, p.y - c);
        ctx.lineTo(p.x + c, p.y + c);
        ctx.moveTo(p.x + c, p.y - c);
        ctx.lineTo(p.x - c, p.y + c);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5 / cam.zoom, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Fog overlay
    this.updateFog();
    if (this.fogCanvas) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.fogCanvas, 0, 0, m.w * TILE, m.h * TILE);
    }
    ctx.restore();

    // Day/night tint (screen space)
    const night = w.nightFactor();
    if (night > 0.01) {
      ctx.fillStyle = `rgba(18,28,70,${0.24 * night})`;
      ctx.fillRect(0, 0, vw, vh);
    }
    this.drawMotes(ctx, vw, vh, dt, night);
    // Vignette
    const g = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.max(vw, vh) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);

    // Drag box (screen space)
    if (ov.dragBox) {
      const { x0, y0, x1, y1 } = ov.dragBox;
      ctx.strokeStyle = '#f7e08a';
      ctx.lineWidth = 1;
      ctx.fillStyle = 'rgba(247,224,138,0.1)';
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      ctx.strokeRect(Math.min(x0, x1) + 0.5, Math.min(y0, y1) + 0.5, Math.abs(x1 - x0), Math.abs(y1 - y0));
    }
  }

  private drawTrails(ctx: CanvasRenderingContext2D, units: Unit[], dt: number) {
    this.trailClock += dt;
    if (this.trailClock > 0.22) {
      this.trailClock = 0;
      for (const u of units) {
        if (u.flying || u.owner === NATURE) continue;
        const pv = this.prev.get(u.id);
        if (!pv || Math.abs(pv.x - u.x) + Math.abs(pv.y - u.y) < 0.2) continue;
        const c = u.cargo > 0 ? '220,200,120' : '40,26,14';
        this.trail.push({ x: u.x - Math.cos(u.angle) * u.radius, y: u.y - Math.sin(u.angle) * u.radius, t: 0, c });
        if (Math.random() < 0.18) this.spawn(u.x, u.y + 3, 'rgba(190,160,110,0.5)', 0.6, 2, 14);
      }
      if (this.trail.length > 1400) this.trail.splice(0, this.trail.length - 1400);
    }
    let dead = 0;
    for (const p of this.trail) {
      p.t += dt;
      if (p.t > 6) {
        dead++;
        continue;
      }
      const a = (1 - p.t / 6) * (p.c === '40,26,14' ? 0.28 : 0.45);
      ctx.fillStyle = `rgba(${p.c},${a.toFixed(3)})`;
      ctx.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4);
    }
    if (dead) this.trail = this.trail.filter((p) => p.t <= 6);
  }

  private drawMotes(ctx: CanvasRenderingContext2D, vw: number, vh: number, dt: number, night: number) {
    if (!this.motes.length) {
      for (let i = 0; i < 46; i++) {
        this.motes.push({ fx: Math.random(), fy: Math.random(), vx: (Math.random() - 0.5) * 0.012, vy: (Math.random() - 0.5) * 0.01, ph: Math.random() * 10 });
      }
    }
    for (const m of this.motes) {
      m.ph += dt;
      m.fx += (m.vx + Math.sin(m.ph * 0.7) * 0.004) * dt;
      m.fy += (m.vy + Math.cos(m.ph * 0.5) * 0.004) * dt;
      if (m.fx < -0.02) m.fx += 1.04;
      if (m.fx > 1.02) m.fx -= 1.04;
      if (m.fy < -0.02) m.fy += 1.04;
      if (m.fy > 1.02) m.fy -= 1.04;
      const x = m.fx * vw;
      const y = m.fy * vh;
      if (night > 0.3) {
        // Fireflies blink in and out.
        const b = Math.max(0, Math.sin(m.ph * 1.9)) * night;
        if (b < 0.05) continue;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 12);
        g.addColorStop(0, `rgba(230,255,140,${(0.55 * b).toFixed(3)})`);
        g.addColorStop(1, 'rgba(230,255,140,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 12, y - 12, 24, 24);
        ctx.fillStyle = `rgba(250,255,200,${b.toFixed(3)})`;
        ctx.fillRect(x - 1, y - 1, 2, 2);
      } else {
        ctx.fillStyle = `rgba(255,250,225,${(0.22 + 0.15 * Math.sin(m.ph * 2)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawNodeAt(ctx: CanvasRenderingContext2D, n: ResourceNode, ov: Overlay) {
    ctx.save();
    ctx.translate(n.x, n.y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(3, 4, n.radius, n.radius * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    drawNode(ctx, n.art, n.radius, n.amount / n.max, n.variant);
    if (ov.hoverId === n.id || ov.selected.has(n.id)) {
      ctx.strokeStyle = '#f7e08a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, n.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawUnit(ctx: CanvasRenderingContext2D, u: Unit, alpha: number, ov: Overlay, cam: Camera) {
    const pv = this.prev.get(u.id);
    const x = pv ? pv.x + (u.x - pv.x) * alpha : u.x;
    const y = pv ? pv.y + (u.y - pv.y) * alpha : u.y;
    const def = unitDef(u.type);
    const s = u.radius * 2.4 * (def.size > 1.6 ? 1.12 : 1.35);
    const sel = ov.selected.has(u.id);
    const creature = u.owner === NATURE || isCreature(u.type);
    // Soft drop shadow
    ctx.fillStyle = 'rgba(10,6,2,0.28)';
    ctx.beginPath();
    ctx.ellipse(x + 2.5, y + (u.flying ? 14 : 4), s * 0.5, s * 0.3, u.angle, 0, Math.PI * 2);
    ctx.fill();
    // Team ring
    const color = creature ? '#b9b2a0' : this.world.players[u.owner]?.color ?? '#999';
    if (sel) {
      ctx.fillStyle = 'rgba(247,224,138,0.16)';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, u.radius + 5, (u.radius + 5) * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (sel || !creature) {
      ctx.strokeStyle = sel ? '#f7e08a' : color;
      ctx.globalAlpha = sel ? 1 : 0.4;
      ctx.lineWidth = (sel ? 2 : 1.4) / Math.max(0.6, cam.zoom);
      ctx.beginPath();
      ctx.ellipse(x, y + 2, u.radius + 2, (u.radius + 2) * 0.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(x, y - (u.flying ? 8 : 0));
    ctx.rotate(u.angle);
    if (u.burnT > 0) {
      ctx.fillStyle = 'rgba(255,120,40,0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, u.radius + 3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.time - u.lastHitT < 0.12 && u.lastHitT > 0) ctx.globalAlpha = 0.65;
    if (creature) drawCreature(ctx, def.art, s, u.anim, u.attackAnim);
    else {
      // Idle ants shuffle their legs and twitch their antennae.
      const idle = u.order.type === 'idle' || u.order.type === 'hold';
      const phase = u.anim + (idle ? Math.sin(this.time * 2.2 + u.id * 1.7) * 0.35 : 0);
      drawAnt(ctx, { art: def.art, size: s, phase, attack: u.attackAnim, pal: this.palette(u.owner), cargo: u.cargo > 0 ? u.cargoType : null, twitch: this.time * (idle ? 5 : 2.5) + u.id * 2.3 });
    }
    ctx.restore();
    if (u.vet > 0 && !creature) {
      ctx.fillStyle = '#f2b437';
      for (let i = 0; i < u.vet; i++) {
        ctx.beginPath();
        ctx.arc(x - (u.vet - 1) * 3 + i * 6, y - u.radius - 12, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const show = sel || ov.hoverId === u.id || u.hp < u.maxHp;
    if (show) this.bars(ctx, u, x, y - u.radius - 7, Math.max(18, u.radius * 2.2), true);
  }

  private bars(ctx: CanvasRenderingContext2D, e: Unit | Building, x: number, y: number, w: number, force: boolean) {
    if (!force && e.hp >= e.maxHp && (e.kind !== 'building' || e.built)) return;
    const f = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
    ctx.fillStyle = f > 0.6 ? '#7ccf5b' : f > 0.3 ? '#e8b52a' : '#e0473a';
    ctx.fillRect(x - w / 2, y, w * f, 3);
    if (e.kind === 'building') {
      const b = e as Building;
      let prog = -1;
      if (!b.built) prog = b.progress;
      else if (b.queue.length) prog = b.queue[0].t / b.queue[0].total;
      else if (b.research) prog = b.research.t / b.research.total;
      if (prog >= 0 && b.owner === this.viewer) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(x - w / 2 - 1, y + 4, w + 2, 4);
        ctx.fillStyle = '#c9a25a';
        ctx.fillRect(x - w / 2, y + 5, w * prog, 2);
      }
    }
  }

  private flag(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
    ctx.strokeStyle = '#2a1e12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 18);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - 18);
    ctx.lineTo(x + 11, y - 14);
    ctx.lineTo(x, y - 10);
    ctx.closePath();
    ctx.fill();
  }
}

/** Minimap renderer. */
export class Minimap {
  private base: HTMLCanvasElement | null = null;
  private fogC: HTMLCanvasElement | null = null;
  private fogImg: ImageData | null = null;
  constructor(public world: World, public viewer: number) {}

  setWorld(w: World) {
    this.world = w;
    this.base = null;
  }

  private buildBase() {
    const m = this.world.map;
    const c = makeCanvas(m.w, m.h);
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(m.w, m.h);
    for (let i = 0; i < m.w * m.h; i++) {
      const t = m.tiles[i];
      const col = t === T_GRASS ? [72, 90, 44] : t === T_PEBBLE ? [120, 118, 110] : t === T_WATER ? [70, 130, 170] : t === T_ROOT ? [70, 46, 28] : [96, 74, 50];
      img.data[i * 4] = col[0];
      img.data[i * 4 + 1] = col[1];
      img.data[i * 4 + 2] = col[2];
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.base = c;
  }

  draw(ctx: CanvasRenderingContext2D, size: number, cam: Camera, vw: number, vh: number) {
    const w = this.world;
    const m = w.map;
    if (!this.base) this.buildBase();
    const sc = size / (Math.max(m.w, m.h) * TILE);
    ctx.fillStyle = '#0c0906';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    if (this.base) ctx.drawImage(this.base, 0, 0, m.w * TILE * sc, m.h * TILE * sc);
    const reveal = w.revealAll;
    const fog = w.fog[this.viewer];
    // Fog: one pixel per tile, scaled up.
    if (!reveal) {
      if (!this.fogC || this.fogC.width !== m.w) {
        this.fogC = makeCanvas(m.w, m.h);
        this.fogImg = this.fogC?.getContext('2d')?.createImageData(m.w, m.h) ?? null;
      }
      if (this.fogC && this.fogImg) {
        const d = this.fogImg.data;
        for (let i = 0; i < m.w * m.h; i++) {
          d[i * 4] = 8;
          d[i * 4 + 1] = 6;
          d[i * 4 + 2] = 4;
          d[i * 4 + 3] = !fog.explored[i] ? 235 : !fog.vis[i] ? 115 : 0;
        }
        this.fogC.getContext('2d')!.putImageData(this.fogImg, 0, 0);
        ctx.drawImage(this.fogC, 0, 0, m.w * TILE * sc, m.h * TILE * sc);
      }
    }
    for (const n of w.nodes) {
      if (n.dead || (!reveal && !w.isExplored(this.viewer, n.x, n.y))) continue;
      ctx.fillStyle = n.rtype === 'water' ? '#8fd0f5' : n.rtype === 'plant' ? '#6fc04e' : n.rtype === 'protein' ? '#c9786a' : '#e2c27a';
      ctx.fillRect(n.x * sc - 1, n.y * sc - 1, 2, 2);
    }
    for (const b of w.buildings) {
      if (b.dead) continue;
      if (!reveal && b.owner !== this.viewer && !(b.seenBy & (1 << this.viewer))) continue;
      ctx.fillStyle = w.players[b.owner]?.color ?? '#999';
      const s = Math.max(3, b.size * TILE * sc);
      ctx.fillRect(b.x * sc - s / 2, b.y * sc - s / 2, s, s);
    }
    for (const u of w.units) {
      if (u.dead) continue;
      if (u.owner !== this.viewer && !reveal && !w.isVisibleTo(this.viewer, u.x, u.y)) continue;
      ctx.fillStyle = u.owner === NATURE ? '#d8d0bc' : w.players[u.owner].color;
      ctx.fillRect(u.x * sc - 1, u.y * sc - 1, 2.5, 2.5);
    }
    // Camera rect
    ctx.strokeStyle = '#f7e08a';
    ctx.lineWidth = 1;
    const cw = (vw / cam.zoom) * sc;
    const ch = (vh / cam.zoom) * sc;
    ctx.strokeRect(cam.x * sc - cw / 2, cam.y * sc - ch / 2, cw, ch);
  }

  /** Convert minimap pixel to world coordinates. */
  toWorld(mx: number, my: number, size: number) {
    const m = this.world.map;
    const sc = size / (Math.max(m.w, m.h) * TILE);
    return { x: mx / sc, y: my / sc };
  }
}
