import { drawAnt } from '../render/art';
import { FACTIONS, FACTION_IDS, PLAYER_COLORS } from '../sim/data';
import { listSlots } from '../sim/game';
import type { Difficulty, GameConfig, GameMode, PlayerSetup } from '../sim/types';
import { palFor, unitIcon } from './icons';
import type { Settings } from './game';

export interface MenuHost {
  settings: Settings;
  saveSettings(): void;
  applyAudio(): void;
  startGame(cfg: GameConfig): void;
  loadSlot(slot: number): void;
  uiSound(): void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const DIFFS: Difficulty[] = ['easy', 'normal', 'hard', 'expert', 'nightmare'];

/** Animated background: ants wandering over soil. */
class MenuBackground {
  private ants = Array.from({ length: 26 }, (_, i) => ({
    x: Math.random(), y: Math.random(), a: Math.random() * 6.28, v: 0.02 + Math.random() * 0.03, f: FACTION_IDS[i % FACTION_IDS.length], ph: Math.random() * 6,
  }));
  private raf = 0;
  private last = performance.now();
  constructor(private c: HTMLCanvasElement) {
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      this.draw(dt);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() {
    cancelAnimationFrame(this.raf);
  }
  private draw(dt: number) {
    const c = this.c;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (c.width !== c.clientWidth || c.height !== c.clientHeight) {
      c.width = c.clientWidth || 800;
      c.height = c.clientHeight || 600;
    }
    ctx.clearRect(0, 0, c.width, c.height);
    for (const a of this.ants) {
      a.a += (Math.random() - 0.5) * dt * 2;
      a.x += Math.cos(a.a) * a.v * dt;
      a.y += Math.sin(a.a) * a.v * dt * (c.width / c.height);
      if (a.x < -0.05) a.x = 1.05;
      if (a.x > 1.05) a.x = -0.05;
      if (a.y < -0.05) a.y = 1.05;
      if (a.y > 1.05) a.y = -0.05;
      a.ph += dt * 12;
      ctx.save();
      ctx.translate(a.x * c.width, a.y * c.height);
      ctx.rotate(a.a);
      drawAnt(ctx, { art: 'worker', size: 26, phase: a.ph, attack: 0, pal: palFor(a.f, '#000') });
      ctx.restore();
    }
  }
}

export class Menus {
  readonly root: HTMLElement;
  private bg: MenuBackground | null = null;
  private faction = 'black';
  private opponents: { faction: string; difficulty: Difficulty }[] = [
    { faction: 'random', difficulty: 'normal' },
  ];
  private mapSize: GameConfig['mapSize'] = 'medium';
  private startRes: GameConfig['startRes'] = 'standard';
  private seed = Math.floor(Math.random() * 99999);

  constructor(parent: HTMLElement, private host: MenuHost) {
    this.root = document.createElement('div');
    this.root.className = 'screen';
    this.root.innerHTML = `<canvas class="bgfx"></canvas><div class="menu-card"></div>`;
    parent.appendChild(this.root);
    this.bg = new MenuBackground(this.root.querySelector('canvas')!);
    this.main();
  }

  destroy() {
    this.bg?.stop();
    this.root.remove();
  }

  private card(html: string) {
    const c = this.root.querySelector('.menu-card') as HTMLElement;
    c.innerHTML = html;
    c.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => this.host.uiSound()));
    return c;
  }

  main() {
    const hasSaves = listSlots().some(Boolean);
    const c = this.card(`<h1 class="title">ANT EMPIRE</h1><div class="subtitle">Colony Wars</div>
      <div class="menu-buttons">
        <button class="primary" data-a="skirmish">New skirmish</button>
        <button data-a="survival">Survival</button>
        <button data-a="load" ${hasSaves ? '' : 'disabled'}>Load game</button>
        <button data-a="help">How to play</button>
        <button data-a="settings">Settings</button>
        <button data-a="credits">Credits</button>
      </div>
      <p style="text-align:center;color:var(--muted);font-size:13px;margin-top:20px">v0.1.0 preview · a real-time strategy game about rival ant colonies</p>`);
    c.querySelector('[data-a=skirmish]')!.addEventListener('click', () => this.setup('skirmish'));
    c.querySelector('[data-a=survival]')!.addEventListener('click', () => this.setup('survival'));
    c.querySelector('[data-a=load]')!.addEventListener('click', () => this.load());
    c.querySelector('[data-a=help]')!.addEventListener('click', () => this.help());
    c.querySelector('[data-a=settings]')!.addEventListener('click', () => this.settingsScreen());
    c.querySelector('[data-a=credits]')!.addEventListener('click', () => this.credits());
  }

  setup(mode: GameMode) {
    const factionCards = FACTION_IDS.map((id) => {
      const f = FACTIONS[id];
      return `<div class="faction ${id === this.faction ? 'sel' : ''}" data-f="${id}">
        <img src="${unitIcon(f.unique.id, id, PLAYER_COLORS[0], 56)}" width="56" height="56" alt="">
        <div><b>${esc(f.name)}</b><small>${esc(f.desc)}</small>
        <small class="plus">+ ${f.strengths.map(esc).join(', ')}</small><small class="minus">− ${f.weaknesses.map(esc).join(', ')}</small>
        <small>Unique: ${esc(f.unique.name)} · Ability: ${esc(f.ability.name)}</small></div></div>`;
    }).join('');
    const facOpts = (sel: string) => `<option value="random" ${sel === 'random' ? 'selected' : ''}>Random</option>` + FACTION_IDS.map((id) => `<option value="${id}" ${sel === id ? 'selected' : ''}>${esc(FACTIONS[id].name)}</option>`).join('');
    const diffOpts = (sel: string) => DIFFS.map((d) => `<option value="${d}" ${sel === d ? 'selected' : ''}>${d[0].toUpperCase() + d.slice(1)}</option>`).join('');
    const opps = mode === 'survival' ? '<p style="color:var(--muted)">Hold out against 12 growing waves of wild insects and raiders. Waves arrive every 90 seconds after a short grace period.</p>' :
      this.opponents.map((o, i) => `<div class="opp"><span style="color:${PLAYER_COLORS[i + 1]};min-width:110px">● Rival ${i + 1}</span>
        <select data-of="${i}">${facOpts(o.faction)}</select><select data-od="${i}">${diffOpts(o.difficulty)}</select>
        ${this.opponents.length > 1 ? `<button data-rm="${i}">Remove</button>` : ''}</div>`).join('') +
      (this.opponents.length < 3 ? '<button data-a="add">+ Add rival colony</button>' : '');
    const c = this.card(`<h2>${mode === 'survival' ? 'Survival' : 'Skirmish'} — choose your colony</h2>
      <div class="factions">${factionCards}</div>
      ${mode === 'skirmish' ? '<h3>Rival colonies</h3>' : '<h3>Survival</h3>'}${opps}
      <h3>Map</h3>
      <div class="row"><label>Map size</label><select data-a="size"><option value="small">Small meadow</option><option value="medium">Garden</option><option value="large">Wild forest floor</option></select>
      <label style="min-width:auto">Start resources</label><select data-a="res"><option value="low">Low</option><option value="standard">Standard</option><option value="high">High</option></select>
      <label style="min-width:auto">Seed</label><input type="number" data-a="seed" value="${this.seed}" style="width:100px"></div>
      <div class="foot"><button data-a="back">Back</button><button class="primary" data-a="start">Start game</button></div>`);
    (c.querySelector('[data-a=size]') as HTMLSelectElement).value = this.mapSize;
    (c.querySelector('[data-a=res]') as HTMLSelectElement).value = this.startRes;
    c.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('click', () => {
      this.faction = (el as HTMLElement).dataset.f!;
      this.host.uiSound();
      this.setup(mode);
    }));
    c.querySelectorAll('[data-of]').forEach((el) => el.addEventListener('change', () => (this.opponents[Number((el as HTMLElement).dataset.of)].faction = (el as HTMLSelectElement).value)));
    c.querySelectorAll('[data-od]').forEach((el) => el.addEventListener('change', () => (this.opponents[Number((el as HTMLElement).dataset.od)].difficulty = (el as HTMLSelectElement).value as Difficulty)));
    c.querySelectorAll('[data-rm]').forEach((el) => el.addEventListener('click', () => {
      this.opponents.splice(Number((el as HTMLElement).dataset.rm), 1);
      this.setup(mode);
    }));
    c.querySelector('[data-a=add]')?.addEventListener('click', () => {
      this.opponents.push({ faction: 'random', difficulty: 'normal' });
      this.setup(mode);
    });
    c.querySelector('[data-a=size]')!.addEventListener('change', (e) => (this.mapSize = (e.target as HTMLSelectElement).value as GameConfig['mapSize']));
    c.querySelector('[data-a=res]')!.addEventListener('change', (e) => (this.startRes = (e.target as HTMLSelectElement).value as GameConfig['startRes']));
    c.querySelector('[data-a=seed]')!.addEventListener('change', (e) => (this.seed = Math.abs(Math.floor(Number((e.target as HTMLInputElement).value))) || 1));
    c.querySelector('[data-a=back]')!.addEventListener('click', () => this.main());
    c.querySelector('[data-a=start]')!.addEventListener('click', () => this.host.startGame(this.config(mode)));
  }

  config(mode: GameMode): GameConfig {
    const pick = (f: string, used: string[]) => {
      if (f !== 'random') return f;
      const free = FACTION_IDS.filter((x) => !used.includes(x));
      const pool = free.length ? free : FACTION_IDS;
      return pool[Math.floor(Math.random() * pool.length)];
    };
    const players: PlayerSetup[] = [{ faction: this.faction, ai: false, difficulty: 'normal' }];
    if (mode === 'skirmish') {
      for (const o of this.opponents) players.push({ faction: pick(o.faction, players.map((p) => p.faction)), ai: true, difficulty: o.difficulty });
    }
    return { mode, seed: this.seed, mapSize: this.mapSize, startRes: this.startRes, players };
  }

  private load() {
    const rows = listSlots().map((s, i) => `<div class="slot"><span>Slot ${i + 1}: ${s ? `${esc(s.label)} <small style="color:var(--muted)">${esc(new Date(s.savedAt).toLocaleString())}</small>` : '<i style="color:var(--muted)">empty</i>'}</span>
      <button data-slot="${i}" ${s ? '' : 'disabled'}>Load</button></div>`).join('');
    const c = this.card(`<h2>Load game</h2>${rows}<div class="foot"><button data-a="back">Back</button></div>`);
    c.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => this.host.loadSlot(Number((b as HTMLElement).dataset.slot))));
    c.querySelector('[data-a=back]')!.addEventListener('click', () => this.main());
  }

  private help() {
    const c = this.card(`<h2>How to play</h2><div class="help">
      <p>You lead an ant colony. Keep your <b>queen</b> alive, grow the colony and destroy every rival queen.</p>
      <h3>Economy</h3><ul>
        <li><b>Food</b> (seeds, fruit, honeydew) and <b>plant matter</b> (leaves) pay for most ants and chambers.</li>
        <li><b>Water</b> (droplets) and <b>protein</b> (carcasses) pay for advanced units and evolutions. Your colony slowly eats food and drinks water.</li>
        <li><b>Pheromones</b> grow by themselves in the Queen's Chamber and power your colony's special ability (<kbd>X</kbd>).</li>
        <li>Workers carry resources to the Queen's Chamber or a Food Storage. Build storages near distant fields.</li></ul>
      <h3>Building</h3><ul>
        <li>Select workers, press <kbd>B</kbd> and choose a chamber. Nurseries raise your population limit.</li>
        <li>Hatchery → Barracks → soldiers. Research Chamber → evolutions, medics, Royal Guard and Healing Chambers.</li></ul>
      <h3>Danger</h3><ul>
        <li>Wild spiders, mantises, antlions and a giant centipede guard rich fields. Wasps raid colonies from their nest.</li>
        <li>At night vision shrinks. Night Vision research removes the penalty.</li></ul>
      <h3>Controls</h3><ul>
        <li>Left-click / drag to select, right-click to move, gather, attack or set rally points.</li>
        <li><kbd>A</kbd> attack-move · <kbd>P</kbd> patrol · <kbd>S</kbd> stop · <kbd>H</kbd> hold · <kbd>Shift</kbd> queue orders · <kbd>Ctrl</kbd>+<kbd>1-9</kbd> groups.</li>
        <li>Arrows, screen edges or middle-drag move the camera; the wheel zooms; <kbd>Esc</kbd> pauses.</li></ul></div>
      <div class="foot"><button data-a="back">Back</button></div>`);
    c.querySelector('[data-a=back]')!.addEventListener('click', () => this.main());
  }

  private settingsScreen() {
    const s = this.host.settings;
    const slider = (k: keyof Settings, label: string) => `<div class="row"><label>${label}</label><input type="range" min="0" max="1" step="0.05" value="${s[k]}" data-k="${k}"></div>`;
    const c = this.card(`<h2>Settings</h2>${slider('master', 'Master volume')}${slider('music', 'Music')}${slider('sfx', 'Sound effects')}${slider('ambient', 'Ambience')}
      <div class="row"><label>Scroll speed</label><input type="range" min="0.4" max="2" step="0.1" value="${s.scrollSpeed}" data-k="scrollSpeed"></div>
      <div class="row"><label>Edge scrolling</label><input type="checkbox" data-c="edgeScroll" ${s.edgeScroll ? 'checked' : ''}></div>
      <div class="row"><label>Show hints</label><input type="checkbox" data-c="showHints" ${s.showHints ? 'checked' : ''}></div>
      <div class="row"><label>Left-click also gives orders</label><input type="checkbox" data-c="simpleMouse" ${s.simpleMouse ? 'checked' : ''}></div>
      <div class="foot"><button data-a="back">Back</button></div>`);
    c.querySelectorAll('input[type=range]').forEach((el) => el.addEventListener('input', () => {
      const k = (el as HTMLInputElement).dataset.k as 'master' | 'music' | 'sfx' | 'ambient' | 'scrollSpeed';
      s[k] = Number((el as HTMLInputElement).value);
      this.host.applyAudio();
      this.host.saveSettings();
    }));
    c.querySelectorAll('input[type=checkbox]').forEach((el) => el.addEventListener('change', () => {
      const k = (el as HTMLInputElement).dataset.c as 'edgeScroll' | 'showHints' | 'simpleMouse';
      s[k] = (el as HTMLInputElement).checked;
      this.host.saveSettings();
    }));
    c.querySelector('[data-a=back]')!.addEventListener('click', () => this.main());
  }

  private credits() {
    const c = this.card(`<h2>Credits</h2><div class="help"><p>Ant Empire: Colony Wars — an original browser strategy game.</p>
      <p>All graphics are drawn in code and all sounds and music are synthesized live in the browser. No third-party art, sound or game content is used.</p></div>
      <div class="foot"><button data-a="back">Back</button></div>`);
    c.querySelector('[data-a=back]')!.addEventListener('click', () => this.main());
  }
}
