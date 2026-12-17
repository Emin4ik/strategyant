import type { AudioEngine } from '../audio/audio';
import { Minimap, Renderer, type Camera, type Overlay } from '../render/renderer';
import { BUILDINGS, FACTIONS, RESEARCH, isCreature, unitDef } from '../sim/data';
import { listSlots, loadFromSlot, saveToSlot } from '../sim/game';
import { TILE } from '../sim/map';
import type { Building, Cost, Entity, GameEvent, ResType, Unit } from '../sim/types';
import { NATURE, RES_TYPES } from '../sim/types';
import { DT, SURVIVAL_WAVES, type World } from '../sim/world';
import { buildingIcon, glyphIcon, researchIcon, unitIcon } from './icons';

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  ambient: number;
  edgeScroll: boolean;
  scrollSpeed: number;
  showHints: boolean;
  /** Left-click on the ground or a target also gives orders (right-click still works). */
  simpleMouse: boolean;
}

export interface SessionHost {
  audio: AudioEngine;
  settings: Settings;
  saveSettings(): void;
  quitToMenu(): void;
  restart(world: World): void;
}

type Mode = 'normal' | 'build' | 'attackMove' | 'patrol' | 'ability' | 'rally';

interface Cmd {
  key: string;
  label: string;
  icon: string;
  tip: string;
  cost?: Cost;
  pher?: number;
  warn?: string | null;
  enabled: boolean;
  active?: boolean;
  run: () => void;
}

const RES_COLOR: Record<string, string> = { food: '#e2c27a', plant: '#6fc04e', protein: '#c9786a', water: '#8fd0f5', pher: '#d58cf0' };
const RES_NAME: Record<string, string> = { food: 'Food', plant: 'Plant matter', protein: 'Protein', water: 'Water', pher: 'Pheromones' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function costHTML(c: Cost | undefined, pher?: number) {
  const parts: string[] = [];
  if (c) for (const r of RES_TYPES) if (c[r]) parts.push(`<span style="color:${RES_COLOR[r]}">${Math.round(c[r]!)} ${RES_NAME[r].split(' ')[0].toLowerCase()}</span>`);
  if (pher) parts.push(`<span style="color:${RES_COLOR.pher}">${pher} pheromones</span>`);
  return parts.join(' · ');
}

export class GameSession {
  readonly root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private mm: HTMLCanvasElement;
  private mmCtx: CanvasRenderingContext2D | null;
  renderer: Renderer;
  private minimap: Minimap;
  cam: Camera = { x: 0, y: 0, zoom: 1 };
  ov: Overlay = { selected: new Set(), hoverId: -1, dragBox: null, ghost: null, abilityTarget: null, pings: [] };
  mode: Mode = 'normal';
  private buildType = '';
  private page: 'main' | 'build' = 'main';
  paused = false;
  speed = 1;
  private acc = 0;
  private last = 0;
  private raf = 0;
  private keys = new Set<string>();
  private mouse = { x: 0, y: 0, inside: false };
  private drag: { sx: number; sy: number; button: number; camX: number; camY: number } | null = null;
  private groups = new Map<number, number[]>();
  private lastGroupKey = { k: -1, t: 0 };
  private lastClick = { id: -1, t: 0 };
  private lastAlert: { x: number; y: number } | null = null;
  private uiT = 0;
  private cardSig = '';
  private selSig = '';
  private cmds: Cmd[] = [];
  private barSig = '';
  private rdrag: { sx: number; sy: number; camX: number; camY: number; moved: boolean } | null = null;
  private tooltip: HTMLElement;
  private overlayEl: HTMLElement | null = null;
  private hintStep = 0;
  private hintHidden = false;
  private ended = false;
  private intensity = 0;
  private destroyed = false;
  private onKeyDown = (e: KeyboardEvent) => this.keyDown(e);
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private onResize = () => this.resize();

  constructor(
    parent: HTMLElement,
    public world: World,
    private host: SessionHost,
  ) {
    this.root = document.createElement('div');
    this.root.id = 'game';
    this.root.innerHTML = `
      <canvas id="view"></canvas>
      <div class="topbar" data-test="topbar">
        <div class="res" data-r="food"><i style="background:${RES_COLOR.food}"></i><b>0</b></div>
        <div class="res" data-r="plant"><i style="background:${RES_COLOR.plant}"></i><b>0</b></div>
        <div class="res" data-r="protein"><i style="background:${RES_COLOR.protein}"></i><b>0</b></div>
        <div class="res" data-r="water"><i style="background:${RES_COLOR.water}"></i><b>0</b></div>
        <div class="res" data-r="pher"><i style="background:${RES_COLOR.pher}"></i><b>0</b></div>
        <div class="res" data-r="pop" title="Population"><span>👥</span><b>0/0</b></div>
        <div class="spacer"></div>
        <div class="clock"></div>
        <span class="speed"></span>
        <button data-act="ability" class="ability" title="Colony ability (X)"></button>
        <button data-act="menu" title="Menu (F10)">☰ Menu</button>
      </div>
      <div class="notices"></div>
      <div class="objective"></div>
      <div class="buildbar" data-test="buildbar"></div>
      <div class="bottom">
        <canvas class="minimap" width="174" height="174"></canvas>
        <div class="selpanel"></div>
        <div class="cmdcard"></div>
      </div>
      <div class="tooltip" style="display:none"></div>`;
    parent.appendChild(this.root);
    this.canvas = this.root.querySelector('#view')!;
    this.ctx = this.canvas.getContext('2d');
    this.mm = this.root.querySelector('.minimap')!;
    this.mmCtx = this.mm.getContext('2d');
    this.tooltip = this.root.querySelector('.tooltip')!;
    this.renderer = new Renderer(world, 0);
    this.minimap = new Minimap(world, 0);
    const p = world.players[0];
    this.cam.x = p.startX;
    this.cam.y = p.startY;
    this.bindInput();
    this.initBuildBar();
    this.resize();
    this.hintHidden = !host.settings.showHints;
    this.notify(world.cfg.mode === 'survival' ? `Survive ${SURVIVAL_WAVES} waves of invaders. Protect your queen!` : 'Grow your colony and destroy every rival queen.', 'good');
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    this.root.remove();
  }

  // ------------------------------------------------------------------ loop

  private frame(now: number) {
    if (this.destroyed) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.step(dt);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  /** Advance the simulation and redraw. Exposed for tests. */
  step(dt: number) {
    const w = this.world;
    if (!this.paused && !w.over) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= DT && n < 8) {
        this.renderer.snapshot();
        w.update();
        this.handleEvents(w.events);
        w.events.length = 0;
        this.acc -= DT;
        n++;
      }
      if (n === 8) this.acc = 0;
    }
    this.scrollCamera(dt);
    for (const p of this.ov.pings) p.t += dt;
    this.ov.pings = this.ov.pings.filter((p) => p.t < 0.6);
    // Prune dead selection
    for (const id of this.ov.selected) {
      const e = w.byId.get(id);
      if (!e || e.dead) this.ov.selected.delete(id);
    }
    this.updateGhost();
    if (this.ctx) {
      const alpha = this.paused ? 1 : Math.min(1, this.acc / DT);
      this.renderer.draw(this.ctx, this.cam, this.canvas.width, this.canvas.height, alpha, dt, this.ov);
    }
    this.uiT -= dt;
    if (this.uiT <= 0) {
      this.uiT = 0.2;
      this.updateHUD();
      if (this.mmCtx) this.minimap.draw(this.mmCtx, this.mm.width, this.cam, this.canvas.width, this.canvas.height);
    }
    this.intensity = Math.max(0, this.intensity - dt * 0.05);
    this.host.audio.update(dt, this.intensity, w.nightFactor());
    if (w.over && !this.ended) this.showEnd();
  }

  private handleEvents(events: GameEvent[]) {
    const a = this.host.audio;
    this.renderer.handleEvents(events);
    for (const e of events) {
      const mine = e.owner === 0;
      switch (e.type) {
        case 'underAttack':
          if (mine) {
            this.notify(e.text ?? 'Under attack!', 'bad');
            this.lastAlert = { x: e.x, y: e.y };
            this.ov.pings.push({ x: e.x, y: e.y, t: 0, color: '#e0473a' });
            a.play('alert');
            this.intensity = 1;
          }
          break;
        case 'unitReady':
          if (mine) a.play('ready');
          break;
        case 'buildingDone':
        case 'researchDone':
          if (mine) {
            this.notify(e.text ?? '', 'good');
            a.play('build');
          }
          break;
        case 'notice':
          if (mine || e.owner === -2) {
            this.notify(e.text ?? '', e.subtype === 'aiAttack' ? 'bad' : '');
            if (e.subtype === 'aiAttack') this.intensity = Math.max(this.intensity, 0.7);
          }
          break;
        case 'wave':
          if (mine) {
            this.notify(e.text ?? '', 'bad');
            a.play('alert');
            this.intensity = 1;
          }
          break;
        case 'hit':
          if (this.world.isVisibleTo(0, e.x, e.y) && this.onScreen(e.x, e.y)) {
            a.play('hit');
            this.intensity = Math.min(1, this.intensity + 0.02);
          }
          break;
        case 'death':
          if (this.world.isVisibleTo(0, e.x, e.y) && this.onScreen(e.x, e.y)) a.play('death');
          break;
        case 'ability':
          if (mine) a.play('ability');
          else if (this.world.isVisibleTo(0, e.x, e.y)) this.notify(`${this.world.players[e.owner]?.name ?? 'A rival'} used ${e.text}!`, 'bad');
          break;
        case 'gather':
          if (mine && this.onScreen(e.x, e.y)) a.play('gather');
          break;
        case 'victory':
          a.play('victory');
          break;
        case 'defeat':
          a.play('defeat');
          break;
      }
    }
  }

  private onScreen(x: number, y: number) {
    const hw = this.canvas.width / 2 / this.cam.zoom;
    const hh = this.canvas.height / 2 / this.cam.zoom;
    return Math.abs(x - this.cam.x) < hw && Math.abs(y - this.cam.y) < hh;
  }

  notify(text: string, kind: '' | 'good' | 'bad' = '') {
    if (!text) return;
    const box = this.root.querySelector('.notices')!;
    const el = document.createElement('div');
    el.className = 'notice ' + kind;
    el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 6) box.firstChild!.remove();
    setTimeout(() => el.remove(), 6000);
  }

  // ------------------------------------------------------------------ camera

  resize() {
    const r = this.root.getBoundingClientRect();
    this.canvas.width = Math.max(320, Math.floor(r.width || window.innerWidth));
    this.canvas.height = Math.max(240, Math.floor(r.height || window.innerHeight));
    this.clampCam();
  }

  private clampCam() {
    const m = this.world.map;
    this.cam.zoom = Math.max(0.4, Math.min(2, this.cam.zoom));
    this.cam.x = Math.max(0, Math.min(m.w * TILE, this.cam.x));
    this.cam.y = Math.max(-100, Math.min(m.h * TILE + 150, this.cam.y));
  }

  private scrollCamera(dt: number) {
    const sp = (700 * this.host.settings.scrollSpeed * dt) / this.cam.zoom;
    let dx = 0, dy = 0;
    if (this.keys.has('arrowleft')) dx -= 1;
    if (this.keys.has('arrowright')) dx += 1;
    if (this.keys.has('arrowup')) dy -= 1;
    if (this.keys.has('arrowdown')) dy += 1;
    if (this.host.settings.edgeScroll && this.mouse.inside && !this.drag) {
      const W = this.canvas.width, H = this.canvas.height;
      if (this.mouse.x < 8) dx -= 1;
      if (this.mouse.x > W - 8) dx += 1;
      if (this.mouse.y < 8) dy -= 1;
      if (this.mouse.y > H - 8) dy += 1;
    }
    if (dx || dy) {
      this.cam.x += dx * sp;
      this.cam.y += dy * sp;
      this.clampCam();
    }
  }

  screenToWorld(sx: number, sy: number) {
    return { x: this.cam.x + (sx - this.canvas.width / 2) / this.cam.zoom, y: this.cam.y + (sy - this.canvas.height / 2) / this.cam.zoom };
  }

  worldToScreen(x: number, y: number) {
    return { x: (x - this.cam.x) * this.cam.zoom + this.canvas.width / 2, y: (y - this.cam.y) * this.cam.zoom + this.canvas.height / 2 };
  }

  // ------------------------------------------------------------------ picking

  pick(x: number, y: number): Entity | null {
    const w = this.world;
    let best: Entity | null = null;
    let bd = Infinity;
    for (const u of w.units) {
      if (u.dead) continue;
      if (u.owner !== 0 && !w.isVisibleTo(0, u.x, u.y) && !w.revealAll) continue;
      const d = Math.hypot(u.x - x, u.y - y);
      if (d < u.radius + 6 && d < bd) {
        bd = d;
        best = u;
      }
    }
    if (best) return best;
    for (const b of w.buildings) {
      if (b.dead) continue;
      if (b.owner !== 0 && !(b.seenBy & 1) && !w.revealAll) continue;
      const h = (b.size * TILE) / 2;
      if (Math.abs(x - b.x) <= h && Math.abs(y - b.y) <= h) return b;
    }
    for (const n of w.nodes) {
      if (n.dead || (!w.isExplored(0, n.x, n.y) && !w.revealAll)) continue;
      if (Math.hypot(n.x - x, n.y - y) < n.radius + 6) return n;
    }
    return null;
  }

  selectedEntities(): Entity[] {
    const out: Entity[] = [];
    for (const id of this.ov.selected) {
      const e = this.world.byId.get(id);
      if (e && !e.dead) out.push(e);
    }
    return out;
  }

  ownSelectedUnits(): Unit[] {
    return this.selectedEntities().filter((e): e is Unit => e.kind === 'unit' && e.owner === 0);
  }

  ownSelectedBuildings(): Building[] {
    return this.selectedEntities().filter((e): e is Building => e.kind === 'building' && e.owner === 0);
  }

  select(ids: number[], add = false) {
    if (!add) this.ov.selected.clear();
    for (const id of ids) this.ov.selected.add(id);
    this.page = 'main';
    this.setMode('normal');
    if (ids.length) this.host.audio.play('click');
  }

  private boxSelect(x0: number, y0: number, x1: number, y1: number, add: boolean) {
    const a = this.screenToWorld(Math.min(x0, x1), Math.min(y0, y1));
    const b = this.screenToWorld(Math.max(x0, x1), Math.max(y0, y1));
    const w = this.world;
    const units = w.units.filter((u) => !u.dead && u.owner === 0 && u.x >= a.x - u.radius && u.x <= b.x + u.radius && u.y >= a.y - u.radius && u.y <= b.y + u.radius);
    // Prefer army over workers and the queen when mixed.
    const army = units.filter((u) => !unitDef(u.type).gather && u.type !== 'queen');
    let pickIds = (army.length ? army : units).map((u) => u.id);
    if (!pickIds.length) {
      pickIds = w.buildings.filter((bd) => !bd.dead && bd.owner === 0 && bd.x >= a.x && bd.x <= b.x && bd.y >= a.y && bd.y <= b.y).map((bd) => bd.id);
    }
    if (pickIds.length || !add) this.select(pickIds, add);
  }

  private selectSameType(e: Entity) {
    if (e.kind === 'resource' || e.owner !== 0) return;
    const ids: number[] = [];
    const list: (Unit | Building)[] = e.kind === 'unit' ? this.world.units : this.world.buildings;
    for (const o of list) if (!o.dead && o.owner === 0 && o.type === e.type && this.onScreen(o.x, o.y)) ids.push(o.id);
    this.select(ids);
  }

  // ------------------------------------------------------------------ input

  private bindInput() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('mousemove', (e) => {
      this.mouse.x = e.offsetX;
      this.mouse.y = e.offsetY;
      this.mouse.inside = true;
      if (this.rdrag) {
        const rd = this.rdrag;
        if (!rd.moved && Math.hypot(e.offsetX - rd.sx, e.offsetY - rd.sy) > 8) {
          rd.moved = true;
          c.classList.add('panning');
        }
        if (rd.moved) {
          this.cam.x = rd.camX - (e.offsetX - rd.sx) / this.cam.zoom;
          this.cam.y = rd.camY - (e.offsetY - rd.sy) / this.cam.zoom;
          this.clampCam();
        }
      }
      if (this.drag) {
        if (this.drag.button === 0) {
          this.ov.dragBox = { x0: this.drag.sx, y0: this.drag.sy, x1: e.offsetX, y1: e.offsetY };
        } else if (this.drag.button === 1) {
          this.cam.x = this.drag.camX - (e.offsetX - this.drag.sx) / this.cam.zoom;
          this.cam.y = this.drag.camY - (e.offsetY - this.drag.sy) / this.cam.zoom;
          this.clampCam();
        }
      }
      const wp = this.screenToWorld(e.offsetX, e.offsetY);
      const h = this.pick(wp.x, wp.y);
      this.ov.hoverId = h ? h.id : -1;
      c.style.cursor = this.mode !== 'normal' ? 'crosshair' : h && h.kind !== 'resource' && h.owner !== 0 && h.owner !== undefined ? 'crosshair' : h ? 'pointer' : 'default';
    });
    c.addEventListener('mouseleave', () => (this.mouse.inside = false));
    c.addEventListener('mousedown', (e) => this.mouseDown(e));
    window.addEventListener('mouseup', (e) => this.mouseUp(e));
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      // Two-finger trackpad swipes pan; pinch (ctrl+wheel) and mouse wheels zoom.
      if (!e.ctrlKey && Math.abs(e.deltaX) > 0.5) {
        this.cam.x += e.deltaX / this.cam.zoom;
        this.cam.y += e.deltaY / this.cam.zoom;
        this.clampCam();
        return;
      }
      const before = this.screenToWorld(e.offsetX, e.offsetY);
      const k = e.ctrlKey ? Math.exp(-e.deltaY * 0.01) : e.deltaY < 0 ? 1.12 : 1 / 1.12;
      this.cam.zoom *= k;
      this.clampCam();
      const after = this.screenToWorld(e.offsetX, e.offsetY);
      this.cam.x += before.x - after.x;
      this.cam.y += before.y - after.y;
      this.clampCam();
    }, { passive: false });
    const mmMove = (e: MouseEvent) => {
      const p = this.minimap.toWorld(e.offsetX, e.offsetY, this.mm.width);
      if (e.buttons & 1) {
        this.cam.x = p.x;
        this.cam.y = p.y;
        this.clampCam();
      }
    };
    this.mm.addEventListener('mousedown', (e) => {
      const p = this.minimap.toWorld(e.offsetX, e.offsetY, this.mm.width);
      if (e.button === 2 || this.mode !== 'normal') {
        this.commandAt(p.x, p.y, -1, e.shiftKey);
      } else {
        this.cam.x = p.x;
        this.cam.y = p.y;
        this.clampCam();
      }
    });
    this.mm.addEventListener('mousemove', mmMove);
    this.mm.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    this.root.querySelector('[data-act=menu]')!.addEventListener('click', () => this.openPause());
    this.root.querySelector('[data-act=ability]')!.addEventListener('click', () => this.useAbility());
    this.root.querySelector('.objective')!.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).classList.contains('x')) {
        this.hintHidden = true;
        this.updateHUD();
      }
    });
  }

  private mouseDown(e: MouseEvent) {
    this.host.audio.start();
    if (this.overlayEl) return;
    const wp = this.screenToWorld(e.offsetX, e.offsetY);
    if (e.button === 1) {
      e.preventDefault();
      this.drag = { sx: e.offsetX, sy: e.offsetY, button: 1, camX: this.cam.x, camY: this.cam.y };
      return;
    }
    if (e.button === 2) {
      if (this.mode !== 'normal') {
        this.setMode('normal');
        if (this.page === 'build') this.page = 'main';
        return;
      }
      // Right-click gives an order on release; right-drag pans the map.
      this.rdrag = { sx: e.offsetX, sy: e.offsetY, camX: this.cam.x, camY: this.cam.y, moved: false };
      return;
    }
    if (e.button === 0) {
      if (this.mode !== 'normal') {
        const t = this.pick(wp.x, wp.y);
        this.commandAt(wp.x, wp.y, t ? t.id : -1, e.shiftKey);
        return;
      }
      this.drag = { sx: e.offsetX, sy: e.offsetY, button: 0, camX: this.cam.x, camY: this.cam.y };
    }
  }

  private mouseUp(e: MouseEvent) {
    const rd = this.rdrag;
    if (rd && e.button === 2) {
      this.rdrag = null;
      this.canvas.classList.remove('panning');
      if (!rd.moved) {
        const wp = this.screenToWorld(rd.sx, rd.sy);
        const t = this.pick(wp.x, wp.y);
        this.commandAt(wp.x, wp.y, t ? t.id : -1, e.shiftKey);
      }
      return;
    }
    const d = this.drag;
    this.drag = null;
    this.ov.dragBox = null;
    if (!d || d.button !== 0 || e.button !== 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const ex = e.clientX - rect.left;
    const ey = e.clientY - rect.top;
    if (Math.hypot(ex - d.sx, ey - d.sy) > 6) {
      this.boxSelect(d.sx, d.sy, ex, ey, e.shiftKey);
      return;
    }
    const wp = this.screenToWorld(d.sx, d.sy);
    const t = this.pick(wp.x, wp.y);
    const now = performance.now();
    if (t && this.lastClick.id === t.id && now - this.lastClick.t < 350) {
      this.selectSameType(t);
      this.lastClick.id = -1;
      return;
    }
    this.lastClick = { id: t ? t.id : -1, t: now };
    // Simple mouse: with your units selected, a left-click on the ground,
    // a resource or an enemy gives the same order as a right-click.
    const own = this.ownSelectedUnits();
    const ownTarget = t && t.kind !== 'resource' && t.owner === 0;
    if (this.host.settings.simpleMouse && own.length && !ownTarget && !e.ctrlKey) {
      this.commandAt(wp.x, wp.y, t ? t.id : -1, e.shiftKey);
      return;
    }
    if (!t) {
      if (!e.shiftKey) this.select([]);
      return;
    }
    if (e.ctrlKey) {
      this.selectSameType(t);
      return;
    }
    if (e.shiftKey && t.kind === 'unit' && t.owner === 0) {
      if (this.ov.selected.has(t.id)) this.ov.selected.delete(t.id);
      else this.ov.selected.add(t.id);
      return;
    }
    this.select([t.id]);
  }

  /** Issue the current mode's command (or a smart right-click) at a world point. */
  commandAt(x: number, y: number, targetId: number, queue: boolean) {
    const w = this.world;
    const units = this.ownSelectedUnits();
    const ids = units.map((u) => u.id);
    const a = this.host.audio;
    switch (this.mode) {
      case 'build': {
        const def = BUILDINGS[this.buildType];
        const tx = Math.floor(x / TILE - def.size / 2 + 0.5);
        const ty = Math.floor(y / TILE - def.size / 2 + 0.5);
        const builders = units.filter((u) => unitDef(u.type).build).map((u) => u.id);
        const res = w.cmdBuild(0, builders, this.buildType, tx, ty, queue);
        if (typeof res === 'string') {
          this.notify(res, 'bad');
          a.play('error');
        } else {
          a.play('command');
          if (!queue) this.setMode('normal');
        }
        return;
      }
      case 'attackMove':
        w.cmdMove(0, ids, x, y, 'attackMove', queue);
        this.ping(x, y, '#e0473a');
        a.play('attack');
        if (!queue) this.setMode('normal');
        return;
      case 'patrol':
        w.cmdPatrol(0, ids, x, y);
        this.ping(x, y, '#4f9be6');
        a.play('command');
        this.setMode('normal');
        return;
      case 'rally':
        w.cmdRally(0, this.ownSelectedBuildings().map((b) => b.id), x, y);
        this.ping(x, y, '#f2b437');
        a.play('command');
        this.setMode('normal');
        return;
      case 'ability': {
        const err = w.cmdAbility(0, x, y);
        if (err) {
          this.notify(err, 'bad');
          a.play('error');
        }
        this.setMode('normal');
        return;
      }
    }
    if (ids.length) {
      const t = targetId >= 0 ? w.byId.get(targetId) : undefined;
      w.cmdSmart(0, ids, x, y, targetId, queue);
      const hostile = t && t.kind !== 'resource' && w.isEnemy(0, t.owner);
      this.ping(t ? t.x : x, t ? t.y : y, hostile ? '#e0473a' : t?.kind === 'resource' ? '#7ccf5b' : '#e8dcb5');
      a.play(hostile ? 'attack' : 'command');
      return;
    }
    const bs = this.ownSelectedBuildings().filter((b) => BUILDINGS[b.type].produces);
    if (bs.length) {
      w.cmdRally(0, bs.map((b) => b.id), x, y);
      this.ping(x, y, '#f2b437');
      a.play('command');
    }
  }

  private ping(x: number, y: number, color: string) {
    this.ov.pings.push({ x, y, t: 0, color });
  }

  setMode(m: Mode, buildType = '') {
    this.mode = m;
    this.buildType = buildType;
    this.ov.ghost = null;
    this.ov.abilityTarget = null;
    this.canvas.classList.toggle('target', m !== 'normal');
    this.cardSig = '';
  }

  private updateGhost() {
    if (this.mode === 'build' && this.mouse.inside) {
      const def = BUILDINGS[this.buildType];
      const wp = this.screenToWorld(this.mouse.x, this.mouse.y);
      const tx = Math.floor(wp.x / TILE - def.size / 2 + 0.5);
      const ty = Math.floor(wp.y / TILE - def.size / 2 + 0.5);
      this.ov.ghost = { type: this.buildType, tx, ty, ok: !this.world.placementError(0, this.buildType, tx, ty) };
    } else if (this.mode === 'ability') {
      const wp = this.screenToWorld(this.mouse.x, this.mouse.y);
      this.ov.abilityTarget = { x: wp.x, y: wp.y, r: 180 };
    }
  }

  private keyDown(e: KeyboardEvent) {
    if (this.destroyed) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
    this.host.audio.start();
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === 'escape' || k === 'f10') {
      e.preventDefault();
      if (this.overlayEl) {
        if (!this.ended) this.closeOverlay();
      } else if (this.mode !== 'normal' || this.page !== 'main') {
        this.page = 'main';
        this.setMode('normal');
      } else if (this.ov.selected.size) this.select([]);
      else this.openPause();
      return;
    }
    if (this.overlayEl) return;
    if (k === 'pause' || (k === 'p' && e.ctrlKey)) {
      e.preventDefault();
      this.paused = !this.paused;
      return;
    }
    // Control groups
    if (/^[0-9]$/.test(k)) {
      const n = Number(k);
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        this.groups.set(n, [...this.ov.selected]);
        this.notify(`Group ${n} assigned.`);
        return;
      }
      const g = (this.groups.get(n) ?? []).filter((id) => this.world.byId.get(id) && !this.world.byId.get(id)!.dead);
      if (e.shiftKey) {
        for (const id of g) this.ov.selected.add(id);
        return;
      }
      if (!g.length) return;
      this.select(g);
      const now = performance.now();
      if (this.lastGroupKey.k === n && now - this.lastGroupKey.t < 400) this.centerOnSelection();
      this.lastGroupKey = { k: n, t: now };
      return;
    }
    if (k === ' ') {
      e.preventDefault();
      if (this.lastAlert) {
        this.cam.x = this.lastAlert.x;
        this.cam.y = this.lastAlert.y;
      }
      return;
    }
    if (k === 'home') {
      this.cam.x = this.world.players[0].startX;
      this.cam.y = this.world.players[0].startY;
      return;
    }
    if (k === '.' || k === 'f1') {
      e.preventDefault();
      const idle = this.world.units.filter((u) => !u.dead && u.owner === 0 && unitDef(u.type).gather && u.order.type === 'idle');
      if (idle.length) {
        const cur = [...this.ov.selected][0];
        const i = Math.max(0, idle.findIndex((u) => u.id === cur) + 1) % idle.length;
        this.select([idle[i].id]);
        this.centerOnSelection();
      } else this.notify('No idle workers.');
      return;
    }
    if (k === '+' || k === '=') this.cam.zoom *= 1.12;
    if (k === '-') this.cam.zoom /= 1.12;
    if (k === 'x' && !e.ctrlKey) {
      this.useAbility();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Command card hotkeys
    const cmd = this.cmds.find((c) => c.key.toLowerCase() === k);
    if (!cmd && k === 'b') {
      if (this.pickBuilders()) {
        this.page = 'build';
        this.cardSig = '';
        this.notify('Pick a chamber to build, then click the ground to place it.');
      }
      return;
    }
    if (cmd) {
      e.preventDefault();
      if (cmd.enabled) cmd.run();
      else {
        this.notify(cmd.warn ?? 'Not available', 'bad');
        this.host.audio.play('error');
      }
    }
  }

  private centerOnSelection() {
    const es = this.selectedEntities();
    if (!es.length) return;
    this.cam.x = es.reduce((s, e) => s + e.x, 0) / es.length;
    this.cam.y = es.reduce((s, e) => s + e.y, 0) / es.length;
    this.clampCam();
  }

  useAbility() {
    const p = this.world.players[0];
    const ab = FACTIONS[p.faction].ability;
    if (p.abilityCd > 0 || p.pher < ab.cost) {
      this.notify(p.abilityCd > 0 ? `${ab.name} recharging (${Math.ceil(p.abilityCd)}s)` : `${ab.name} needs ${ab.cost} pheromones`, 'bad');
      this.host.audio.play('error');
      return;
    }
    if (ab.targeted) this.setMode('ability');
    else {
      const err = this.world.cmdAbility(0, this.cam.x, this.cam.y);
      if (err) this.notify(err, 'bad');
    }
  }

  // ------------------------------------------------------------------ HUD

  private buildCommands(): Cmd[] {
    const w = this.world;
    const p = w.players[0];
    const cmds: Cmd[] = [];
    const units = this.ownSelectedUnits();
    const bs = this.ownSelectedBuildings();
    const team = p.color;
    const affordWarn = (c: Cost) => (w.canAfford(0, c) ? null : 'Not enough resources');
    if (units.length) {
      const workers = units.filter((u) => unitDef(u.type).build);
      if (this.page === 'build' && workers.length) {
        for (const def of Object.values(BUILDINGS)) {
          if (!def.buildable) continue;
          const cost = w.scaledCost(0, def.cost);
          const req = w.missingReq(0, def.requires);
          cmds.push({
            key: def.hotkey, label: def.name.replace('Acid Defense ', '').replace(' Chamber', ''), icon: buildingIcon(def.id, team), tip: `<b>${def.name}</b><br>${def.desc}`,
            cost, warn: req ?? affordWarn(cost), enabled: !req && w.canAfford(0, cost), active: this.mode === 'build' && this.buildType === def.id,
            run: () => this.setMode('build', def.id),
          });
        }
        cmds.push({ key: 'Escape', label: 'Back', icon: glyphIcon('↩', '#e8dcb5'), tip: 'Back (Esc)', enabled: true, run: () => { this.page = 'main'; this.setMode('normal'); } });
        return cmds;
      }
      const fighters = units.some((u) => unitDef(u.type).damage > 0);
      cmds.push({ key: 'M', label: 'Move', icon: glyphIcon('➜', '#e8dcb5'), tip: 'Move (M) — right-click also moves.', enabled: true, run: () => this.notify('Right-click the ground to move.') });
      cmds.push({ key: 'S', label: 'Stop', icon: glyphIcon('■', '#e8dcb5'), tip: 'Stop (S)', enabled: true, run: () => w.cmdStop(0, units.map((u) => u.id)) });
      cmds.push({ key: 'H', label: 'Hold', icon: glyphIcon('⛊', '#e8dcb5'), tip: 'Hold position (H): attack only what comes in range.', enabled: true, run: () => w.cmdHold(0, units.map((u) => u.id)) });
      if (fighters) cmds.push({ key: 'A', label: 'Attack', icon: glyphIcon('⚔', '#e0473a'), tip: 'Attack-move (A): move and fight anything on the way.', enabled: true, active: this.mode === 'attackMove', run: () => this.setMode('attackMove') });
      cmds.push({ key: 'P', label: 'Patrol', icon: glyphIcon('⇄', '#4f9be6'), tip: 'Patrol (P) between here and a point.', enabled: true, active: this.mode === 'patrol', run: () => this.setMode('patrol') });
      if (workers.length) {
        cmds.push({ key: 'B', label: 'Build', icon: buildingIcon('nursery', team), tip: 'Build a chamber (B).', enabled: true, run: () => { this.page = 'build'; this.cardSig = ''; } });
        if (workers.some((u) => u.cargo > 0)) cmds.push({ key: 'R', label: 'Return', icon: glyphIcon('⤓', '#7ccf5b'), tip: 'Return cargo (R).', enabled: true, run: () => w.cmdReturnCargo(0, workers.map((u) => u.id)) });
      }
      return cmds;
    }
    if (bs.length) {
      const b = bs[0];
      const def = BUILDINGS[b.type];
      if (!b.built) {
        cmds.push({ key: 'Escape', label: 'Cancel', icon: glyphIcon('✕', '#e0473a'), tip: 'Cancel construction (75% refund).', enabled: true, run: () => w.cmdCancelBuilding(0, b.id) });
        return cmds;
      }
      for (const type of w.producibleUnits(b)) {
        const ud = unitDef(type);
        const cost = w.unitCost(0, type);
        const req = w.missingReq(0, ud.requires);
        const popFull = p.popUsed + ud.pop > p.popCap;
        cmds.push({
          key: ud.hotkey, label: ud.name, icon: unitIcon(type, p.faction, team), tip: `<b>${ud.name}</b><br>${ud.desc}<br><small>HP ${ud.hp} · Dmg ${ud.damage} · Range ${ud.range} · Pop ${ud.pop}</small>`,
          cost, warn: req ?? affordWarn(cost) ?? (popFull ? 'Population limit — build a Nursery' : null), enabled: !req && w.canAfford(0, cost),
          run: () => {
            // Spread training across all selected chambers of the same kind.
            const pool = bs.filter((o) => o.built && w.producibleUnits(o).includes(type)).sort((x, y) => x.queue.length - y.queue.length);
            const err = w.cmdTrain(0, pool[0].id, type);
            if (err) {
              this.notify(err, 'bad');
              this.host.audio.play('error');
            } else this.host.audio.play('click');
          },
        });
      }
      if (def.research) {
        for (const r of Object.values(RESEARCH)) {
          if (p.upgrades.includes(r.id)) continue;
          const cost = w.scaledCost(0, r.cost);
          const busy = w.buildings.some((o) => !o.dead && o.owner === 0 && o.research?.id === r.id);
          cmds.push({
            key: r.hotkey, label: r.name, icon: researchIcon(r.id), tip: `<b>${r.name}</b><br>${r.desc}<br><small>${r.time}s</small>`,
            cost, warn: b.research ? 'Already researching' : busy ? 'In progress' : affordWarn(cost), enabled: !b.research && !busy && w.canAfford(0, cost),
            run: () => {
              const err = w.cmdResearch(0, b.id, r.id);
              if (err) this.notify(err, 'bad');
              else this.host.audio.play('click');
            },
          });
        }
        if (b.research) cmds.push({ key: 'Escape', label: 'Cancel', icon: glyphIcon('✕', '#e0473a'), tip: 'Cancel research (full refund).', enabled: true, run: () => w.cmdCancelResearch(0, b.id) });
      }
      if (def.produces) cmds.push({ key: 'Y', label: 'Rally', icon: glyphIcon('⚑', '#f2b437'), tip: 'Set rally point (Y). Right-click also sets it. Rally on a resource to auto-gather.', enabled: true, active: this.mode === 'rally', run: () => this.setMode('rally') });
    }
    return cmds;
  }

  private renderCard() {
    const cmds = this.buildCommands();
    this.cmds = cmds;
    const sig = cmds.map((c) => `${c.key}${c.enabled ? 1 : 0}${c.active ? 1 : 0}${c.label}`).join('|');
    if (sig === this.cardSig) return;
    this.cardSig = sig;
    const card = this.root.querySelector('.cmdcard') as HTMLElement;
    card.innerHTML = '';
    cmds.forEach((c, i) => {
      const btn = document.createElement('button');
      btn.className = 'cmd' + (c.active ? ' active' : '');
      btn.dataset.key = c.key;
      btn.disabled = !c.enabled;
      const hk = c.key === 'Escape' ? 'Esc' : c.key;
      btn.innerHTML = `<span class="hk">${esc(hk)}</span>${c.icon ? `<img src="${c.icon}" width="34" height="34" alt="">` : ''}<span>${esc(c.label)}</span>`;
      btn.addEventListener('click', () => {
        this.host.audio.start();
        const cur = this.cmds[i];
        if (cur && cur.enabled) cur.run();
        this.cardSig = '';
      });
      btn.addEventListener('mouseenter', () => this.showTip(btn, i));
      btn.addEventListener('mouseleave', () => (this.tooltip.style.display = 'none'));
      card.appendChild(btn);
    });
  }

  private showTip(el: HTMLElement, i: number) {
    const c = this.cmds[i];
    if (!c) return;
    const r = el.getBoundingClientRect();
    const cost = costHTML(c.cost, c.pher);
    this.tooltip.innerHTML = `${c.tip}${cost ? `<div class="cost">${cost}</div>` : ''}${c.warn ? `<div class="warn">${esc(c.warn)}</div>` : ''}`;
    this.tooltip.style.display = 'block';
    this.tooltip.style.left = `${Math.max(4, r.left - 120)}px`;
    this.tooltip.style.bottom = `${window.innerHeight - r.top + 8}px`;
  }

  private updateHUD() {
    const w = this.world;
    const p = w.players[0];
    for (const r of RES_TYPES) {
      const el = this.root.querySelector(`[data-r=${r}]`) as HTMLElement;
      el.querySelector('b')!.textContent = String(Math.floor(p.res[r as ResType]));
      el.classList.toggle('low', (r === 'food' || r === 'water') && p.hungry);
      el.title = RES_NAME[r];
    }
    (this.root.querySelector('[data-r=pher] b') as HTMLElement).textContent = String(Math.floor(p.pher));
    (this.root.querySelector('[data-r=pher]') as HTMLElement).title = 'Pheromones (powers the colony ability)';
    const pop = this.root.querySelector('[data-r=pop]') as HTMLElement;
    pop.querySelector('b')!.textContent = `${p.popUsed}/${p.popCap}`;
    pop.classList.toggle('low', p.popUsed >= p.popCap);
    const mins = Math.floor(w.time / 60);
    const secs = Math.floor(w.time % 60).toString().padStart(2, '0');
    const night = w.isNight();
    let clock = `${night ? '☾ Night' : '☀ Day'} · ${mins}:${secs}`;
    if (w.cfg.mode === 'survival') clock += ` · Wave ${w.survival.wave}/${SURVIVAL_WAVES}`;
    (this.root.querySelector('.clock') as HTMLElement).textContent = clock;
    (this.root.querySelector('.speed') as HTMLElement).textContent = this.paused ? 'PAUSED' : this.speed !== 1 ? `${this.speed}×` : '';
    const ab = FACTIONS[p.faction].ability;
    const abBtn = this.root.querySelector('[data-act=ability]') as HTMLButtonElement;
    abBtn.textContent = p.abilityCd > 0 ? `${ab.name} ${Math.ceil(p.abilityCd)}s` : `✦ ${ab.name} (X)`;
    abBtn.disabled = p.abilityCd > 0 || p.pher < ab.cost;
    abBtn.title = `${ab.desc} Costs ${ab.cost} pheromones. Hotkey X.`;
    this.renderCard();
    this.renderBuildBar();
    this.renderSelection();
    this.renderHint();
  }

  // ------------------------------------------------------------------ build bar

  /** Make sure some of your workers are selected to build; returns false if you have none. */
  private pickBuilders(): boolean {
    const w = this.world;
    if (this.ownSelectedUnits().some((u) => unitDef(u.type).build)) {
      const builders = this.ownSelectedUnits().filter((u) => unitDef(u.type).build);
      this.select(builders.map((u) => u.id));
      return true;
    }
    const workers = w.units.filter((u) => !u.dead && u.owner === 0 && unitDef(u.type).build);
    if (!workers.length) {
      this.notify('You have no workers. Click your Queen Chamber and train one.', 'bad');
      this.host.audio.play('error');
      return false;
    }
    const busy = (u: Unit) => u.order.type === 'build';
    const score = (u: Unit) => (busy(u) ? 1e9 : 0) + (u.order.type === 'idle' ? 0 : 1e6) + Math.hypot(u.x - this.cam.x, u.y - this.cam.y);
    workers.sort((a, b) => score(a) - score(b));
    this.select([workers[0].id]);
    return true;
  }

  private startBuild(type: string) {
    const w = this.world;
    const def = BUILDINGS[type];
    const cost = w.scaledCost(0, def.cost);
    const req = w.missingReq(0, def.requires);
    if (req || !w.canAfford(0, cost)) {
      this.notify(req ?? `Not enough resources for the ${def.name}.`, 'bad');
      this.host.audio.play('error');
      return;
    }
    if (!this.pickBuilders()) return;
    this.page = 'build';
    this.setMode('build', type);
    this.host.audio.play('click');
    this.notify(`Click the ground to place the ${def.name}. Right-click or Esc cancels.`);
  }

  private initBuildBar() {
    const bar = this.root.querySelector('.buildbar') as HTMLElement;
    const team = this.world.players[0].color;
    const group = (title: string, cls: string, ids: string[]) =>
      `<div class="bgroup ${cls}"><div class="btitle">${title}</div><div class="bbtns">${ids
        .filter((id) => BUILDINGS[id]?.buildable)
        .map((id) => {
          const d = BUILDINGS[id];
          return `<button class="bbtn" data-b="${id}"><img src="${buildingIcon(id, team, 48)}" width="34" height="34" alt=""><span class="hk">${esc(d.hotkey)}</span><span class="bn">${esc(d.name.replace('Acid Defense ', '').replace(' Chamber', '').replace('Defensive ', ''))}</span></button>`;
        })
        .join('')}</div></div>`;
    bar.innerHTML =
      group('🏠 Build', 'eco', ['nursery', 'storage', 'hatchery', 'farm', 'barracks', 'research', 'healing']) +
      group('🛡 Defences', 'def', ['tower', 'watchtower', 'tunnel']);
    bar.querySelectorAll<HTMLButtonElement>('.bbtn').forEach((btn) => {
      const id = btn.dataset.b!;
      btn.addEventListener('click', () => this.startBuild(id));
      btn.addEventListener('mouseenter', () => {
        const d = BUILDINGS[id];
        const cost = costHTML(this.world.scaledCost(0, d.cost));
        const req = this.world.missingReq(0, d.requires);
        const r = btn.getBoundingClientRect();
        this.tooltip.innerHTML = `<b>${esc(d.name)}</b> <kbd>B</kbd> <kbd>${esc(d.hotkey)}</kbd><br>${d.desc}${cost ? `<div class="cost">${cost}</div>` : ''}${req ? `<div class="warn">${esc(req)}</div>` : ''}`;
        this.tooltip.style.display = 'block';
        this.tooltip.style.left = `${Math.max(4, r.left)}px`;
        this.tooltip.style.bottom = `${window.innerHeight - r.top + 8}px`;
      });
      btn.addEventListener('mouseleave', () => (this.tooltip.style.display = 'none'));
    });
  }

  private renderBuildBar() {
    const w = this.world;
    const bar = this.root.querySelector('.buildbar') as HTMLElement;
    const parts: string[] = [];
    const btns = bar.querySelectorAll<HTMLButtonElement>('.bbtn');
    btns.forEach((btn) => {
      const d = BUILDINGS[btn.dataset.b!];
      const ok = !w.missingReq(0, d.requires) && w.canAfford(0, w.scaledCost(0, d.cost));
      const active = this.mode === 'build' && this.buildType === d.id;
      parts.push(`${ok ? 1 : 0}${active ? 1 : 0}`);
    });
    const sig = parts.join('');
    if (sig === this.barSig) return;
    this.barSig = sig;
    btns.forEach((btn, i) => {
      btn.classList.toggle('off', parts[i][0] === '0');
      btn.classList.toggle('active', parts[i][1] === '1');
    });
  }

  private renderSelection() {
    const panel = this.root.querySelector('.selpanel') as HTMLElement;
    const es = this.selectedEntities();
    const w = this.world;
    if (!es.length) {
      const sig = 'none';
      if (this.selSig !== sig) {
        this.selSig = sig;
        const f = FACTIONS[w.players[0].faction];
        panel.innerHTML = `<div class="name">${esc(f.name)}</div><div class="desc">${esc(f.desc)}</div>
          <div class="stats"><span>Drag to select · Right-click to command · <kbd>B</kbd> build · <kbd>A</kbd> attack-move · <kbd>Ctrl</kbd>+<kbd>1-9</kbd> groups · <kbd>.</kbd> idle worker · <kbd>Space</kbd> last alert</span></div>`;
      }
      return;
    }
    if (es.length === 1) {
      const e = es[0];
      panel.innerHTML = this.singleHTML(e);
      panel.querySelectorAll('[data-q]').forEach((el) => {
        el.addEventListener('click', () => {
          w.cmdCancelTrain(0, e.id, Number((el as HTMLElement).dataset.q));
          this.selSig = '';
        });
      });
      return;
    }
    // Multi selection: group icons
    const html = es.slice(0, 48).map((e) => {
      const u = e as Unit;
      const f = Math.max(0, u.hp / u.maxHp);
      const icon = u.kind === 'unit' ? unitIcon(u.type, w.players[u.owner]?.faction ?? 'black', w.players[u.owner]?.color ?? '#999', 40) : buildingIcon((e as Building).type, w.players[e.owner]?.color ?? '#999', 40);
      return `<div class="ic" data-id="${e.id}"><img src="${icon}" width="36" height="36" alt=""><div class="hp"><div style="width:${f * 100}%;background:${f > 0.6 ? '#7ccf5b' : f > 0.3 ? '#e8b52a' : '#e0473a'}"></div></div></div>`;
    }).join('');
    panel.innerHTML = `<div class="name">${es.length} selected</div><div class="icons">${html}</div>`;
    panel.querySelectorAll('[data-id]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        const id = Number((el as HTMLElement).dataset.id);
        if ((ev as MouseEvent).shiftKey) this.ov.selected.delete(id);
        else this.select([id]);
      });
    });
  }

  private singleHTML(e: Entity): string {
    const w = this.world;
    if (e.kind === 'resource') {
      return `<div class="name">${esc(RES_NAME[e.rtype])} · ${esc(e.art)}</div><div class="desc">Workers can gather this. Right-click with workers selected.</div><div class="stats"><span>Remaining <b>${Math.floor(e.amount)}</b> / ${e.max}</span></div>`;
    }
    const owner = e.owner === NATURE ? 'Wildlife' : w.players[e.owner]?.name ?? '';
    const f = Math.max(0, e.hp / e.maxHp);
    const hp = `<div class="hpbar"><div style="width:${f * 100}%;background:${f > 0.6 ? '#7ccf5b' : f > 0.3 ? '#e8b52a' : '#e0473a'}"></div></div>`;
    if (e.kind === 'unit') {
      const d = unitDef(e.type);
      const name = e.type === 'queen' ? `Queen of ${w.players[e.owner].name}` : d.name;
      const vet = e.vet ? ` · ${'★'.repeat(e.vet)}` : '';
      const cargo = e.cargo > 0 ? `<span>Carrying <b>${Math.floor(e.cargo)} ${e.cargoType}</b></span>` : '';
      const dmg = e.owner >= 0 ? w.damageAgainst(e, e) : d.damage;
      return `<div class="name">${esc(name)}${vet}</div><div class="desc">${esc(owner)} · ${esc(d.desc)}</div>${hp}
        <div class="stats"><span>HP <b>${Math.ceil(e.hp)}/${e.maxHp}</b></span><span>Damage <b>${Math.round(dmg)}</b></span><span>Armor <b>${w.armorOf(e)}</b></span>
        <span>Range <b>${d.range}</b></span><span>Speed <b>${Math.round(w.speedOf(e))}</b></span>${isCreature(e.type) ? '' : `<span>Kills <b>${e.kills}</b></span>`}${cargo}
        <span>Order <b>${e.order.type}</b></span></div>`;
    }
    const d = BUILDINGS[e.type];
    let extra = '';
    if (e.owner === 0) {
      if (!e.built) extra = `<div class="stats"><span>Construction <b>${Math.floor(e.progress * 100)}%</b></span></div>`;
      if (e.queue.length) {
        const p = w.players[e.owner];
        extra += `<div class="queue">${e.queue.map((q, i) => `<div class="ic" data-q="${i}" title="Click to cancel"><img src="${unitIcon(q.unit, p.faction, p.color, 40)}" width="38" height="38" alt="">${i === 0 ? `<div class="p" style="width:${(q.t / q.total) * 100}%"></div>` : ''}</div>`).join('')}</div>`;
      }
      if (e.research) extra += `<div class="stats"><span>Researching <b>${RESEARCH[e.research.id].name}</b> ${Math.floor((e.research.t / e.research.total) * 100)}%</span></div>`;
    }
    const perks: string[] = [];
    if (d.pop) perks.push(`+${d.pop} population`);
    if (d.dropoff) perks.push('Resource drop-off');
    if (d.foodPerSec) perks.push(`+${d.foodPerSec} food/s`);
    if (d.attack) perks.push(`Attack ${d.attack.damage} · range ${d.attack.range}`);
    return `<div class="name">${esc(d.name)}</div><div class="desc">${esc(owner)} · ${esc(d.desc)}</div>${hp}
      <div class="stats"><span>HP <b>${Math.ceil(e.hp)}/${e.maxHp}</b></span><span>Armor <b>${w.armorOf(e)}</b></span>${perks.map((x) => `<span>${esc(x)}</span>`).join('')}</div>${extra}`;
  }

  private renderHint() {
    const el = this.root.querySelector('.objective') as HTMLElement;
    const w = this.world;
    const p = w.players[0];
    if (this.hintHidden) {
      el.style.display = 'none';
      return;
    }
    el.style.display = '';
    const has = (t: string) => w.buildings.some((b) => !b.dead && b.owner === 0 && b.type === t && b.built);
    const army = w.units.filter((u) => !u.dead && u.owner === 0 && !unitDef(u.type).gather && u.type !== 'queen' && u.type !== 'scout').length;
    const steps: [boolean, string][] = [
      [p.stats.gathered >= 60, 'Drag a box around your <b>workers</b>, then click a seed pile, leaf or droplet to gather.'],
      [has('nursery'), 'Click <b>Nursery</b> on the build bar (bottom left), then click the ground to place it (+10 population).'],
      [has('hatchery'), 'Build a <b>Hatchery</b> from the build bar. It unlocks the Barracks.'],
      [has('barracks'), 'Build a <b>Barracks</b> from the build bar to train soldiers.'],
      [has('tower'), 'Guard your nest: build an <b>Acid Tower</b> from the <b>Defences</b> group.'],
      [army >= 8, 'Click the Barracks and train <b>8 soldiers or spitters</b>. Set a rally point with a right-click.'],
    ];
    while (this.hintStep < steps.length && steps[this.hintStep][0]) this.hintStep++;
    const goal = w.cfg.mode === 'survival' ? `Survive wave ${Math.max(1, w.survival.wave)} of ${SURVIVAL_WAVES}.` : `Destroy the rival queens: ${w.players.filter((o) => o.id !== 0 && o.alive).length} left.`;
    const tip = this.hintStep < steps.length ? steps[this.hintStep][1] : 'Press <kbd>A</kbd> and click to attack-move your army. Research upgrades in the Research Chamber.';
    el.innerHTML = `<span class="x" title="Hide hints">✕</span><b>Goal:</b> ${goal}<br><b>Next:</b> ${tip}`;
  }

  // ------------------------------------------------------------------ overlays

  private closeOverlay() {
    this.overlayEl?.remove();
    this.overlayEl = null;
    this.paused = false;
  }

  private overlay(html: string): HTMLElement {
    this.overlayEl?.remove();
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="menu-card">${html}</div>`;
    this.root.appendChild(o);
    this.overlayEl = o;
    return o;
  }

  openPause() {
    if (this.ended) return;
    this.paused = true;
    const o = this.overlay(`<h2>Paused</h2><div class="menu-buttons">
      <button data-a="resume" class="primary">Resume</button>
      <button data-a="save">Save game</button>
      <button data-a="load">Load game</button>
      <button data-a="settings">Settings</button>
      <button data-a="speed">Game speed: ${this.speed}×</button>
      <button data-a="help">Controls</button>
      <button data-a="quit">Quit to main menu</button></div>`);
    o.querySelector('[data-a=resume]')!.addEventListener('click', () => this.closeOverlay());
    o.querySelector('[data-a=save]')!.addEventListener('click', () => this.openSlots('save'));
    o.querySelector('[data-a=load]')!.addEventListener('click', () => this.openSlots('load'));
    o.querySelector('[data-a=settings]')!.addEventListener('click', () => this.openSettings());
    o.querySelector('[data-a=help]')!.addEventListener('click', () => this.openHelp());
    o.querySelector('[data-a=speed]')!.addEventListener('click', (ev) => {
      this.speed = this.speed === 1 ? 1.5 : this.speed === 1.5 ? 2 : this.speed === 2 ? 0.5 : 1;
      (ev.target as HTMLElement).textContent = `Game speed: ${this.speed}×`;
    });
    o.querySelector('[data-a=quit]')!.addEventListener('click', () => this.host.quitToMenu());
  }

  private openSlots(kind: 'save' | 'load') {
    const slots = listSlots();
    const rows = slots.map((s, i) => `<div class="slot"><span>Slot ${i + 1}: ${s ? `${esc(s.label)} <small style="color:var(--muted)">${esc(new Date(s.savedAt).toLocaleString())}</small>` : '<i style="color:var(--muted)">empty</i>'}</span>
      <button data-slot="${i}" ${kind === 'load' && !s ? 'disabled' : ''}>${kind === 'save' ? 'Save' : 'Load'}</button></div>`).join('');
    const o = this.overlay(`<h2>${kind === 'save' ? 'Save game' : 'Load game'}</h2>${rows}<div class="foot"><button data-a="back">Back</button></div>`);
    o.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
      const i = Number((b as HTMLElement).dataset.slot);
      if (kind === 'save') {
        try {
          saveToSlot(this.world, i);
          this.notify(`Game saved to slot ${i + 1}.`, 'good');
        } catch {
          this.notify('Could not save: browser storage is full or blocked.', 'bad');
        }
        this.openPause();
      } else {
        const w = loadFromSlot(i);
        if (w) this.host.restart(w);
      }
    }));
    o.querySelector('[data-a=back]')!.addEventListener('click', () => this.openPause());
  }

  private openSettings() {
    const s = this.host.settings;
    const slider = (k: keyof Settings, label: string) => `<div class="row"><label>${label}</label><input type="range" min="0" max="1" step="0.05" value="${s[k]}" data-k="${k}"></div>`;
    const o = this.overlay(`<h2>Settings</h2>${slider('master', 'Master volume')}${slider('music', 'Music')}${slider('sfx', 'Sound effects')}${slider('ambient', 'Ambience')}
      <div class="row"><label>Edge scrolling</label><input type="checkbox" data-c="edgeScroll" ${s.edgeScroll ? 'checked' : ''}></div>
      <div class="row"><label>Show hints</label><input type="checkbox" data-c="showHints" ${s.showHints ? 'checked' : ''}></div>
      <div class="row"><label>Left-click also gives orders</label><input type="checkbox" data-c="simpleMouse" ${s.simpleMouse ? 'checked' : ''}></div>
      <div class="foot"><button data-a="back">Back</button></div>`);
    o.querySelectorAll('input[type=range]').forEach((el) => el.addEventListener('input', () => {
      const k = (el as HTMLInputElement).dataset.k as 'master' | 'music' | 'sfx' | 'ambient';
      s[k] = Number((el as HTMLInputElement).value);
      this.host.audio.vol = { master: s.master, music: s.music, sfx: s.sfx, ambient: s.ambient };
      this.host.audio.applyVolumes();
      this.host.saveSettings();
    }));
    o.querySelectorAll('input[type=checkbox]').forEach((el) => el.addEventListener('change', () => {
      const k = (el as HTMLInputElement).dataset.c as 'edgeScroll' | 'showHints' | 'simpleMouse';
      s[k] = (el as HTMLInputElement).checked;
      if (k === 'showHints') this.hintHidden = !s.showHints;
      this.host.saveSettings();
    }));
    o.querySelector('[data-a=back]')!.addEventListener('click', () => this.openPause());
  }

  private openHelp() {
    const o = this.overlay(`<h2>Controls</h2><div class="help"><ul>
      <li>Left-click or drag a box to select. Double-click or <kbd>Ctrl</kbd>+click selects all of that type on screen.</li>
      <li>Right-click (or left-click, with simple mouse on): move, gather, attack, help build, or set a rally point.</li>
      <li>Build chambers and defences from the bar above the minimap, or <kbd>B</kbd> then a letter.</li>
      <li><kbd>A</kbd> attack-move · <kbd>P</kbd> patrol · <kbd>S</kbd> stop · <kbd>H</kbd> hold · <kbd>B</kbd> build menu · <kbd>Shift</kbd> queue orders.</li>
      <li><kbd>Ctrl</kbd>+<kbd>1-9</kbd> make a group, <kbd>1-9</kbd> select it, press twice to jump to it.</li>
      <li><kbd>X</kbd> colony ability · <kbd>.</kbd> next idle worker · <kbd>Space</kbd> last alert · <kbd>Home</kbd> your queen.</li>
      <li>Arrow keys, screen edges, right- or middle-drag, or a two-finger swipe move the camera. Mouse wheel or pinch zooms toward the cursor.</li>
      <li><kbd>Esc</kbd> clears the selection, then opens this menu.</li></ul></div>
      <div class="foot"><button data-a="back">Back</button></div>`);
    o.querySelector('[data-a=back]')!.addEventListener('click', () => this.openPause());
  }

  private showEnd() {
    this.ended = true;
    const w = this.world;
    const win = w.winner === 0;
    const rows = w.players.map((p) => `<tr><td style="color:${p.color}">${esc(p.name)} <small>(${esc(FACTIONS[p.faction].name)})</small></td><td>${Math.floor(p.stats.gathered)}</td><td>${p.stats.trained}</td><td>${p.stats.built}</td><td>${p.stats.killed}</td><td>${p.stats.lost}</td><td>${p.alive ? '✓' : '✕'}</td></tr>`).join('');
    const mins = Math.floor(w.time / 60);
    const o = this.overlay(`<div class="result-title ${win ? 'win' : 'lose'}">${win ? 'Victory!' : 'Defeat'}</div>
      <p style="text-align:center;color:var(--muted)">${win ? (w.cfg.mode === 'survival' ? 'Your colony survived every wave.' : 'Every rival queen has fallen. The meadow is yours.') : 'Your queen has fallen.'} Game time ${mins} min.</p>
      <table class="stats-t"><tr><th>Colony</th><th>Gathered</th><th>Trained</th><th>Built</th><th>Kills</th><th>Losses</th><th>Alive</th></tr>${rows}</table>
      <div class="foot"><button data-a="watch">Keep watching</button><button data-a="quit" class="primary">Main menu</button></div>`);
    o.querySelector('[data-a=quit]')!.addEventListener('click', () => this.host.quitToMenu());
    o.querySelector('[data-a=watch]')!.addEventListener('click', () => {
      this.overlayEl?.remove();
      this.overlayEl = null;
    });
  }
}
