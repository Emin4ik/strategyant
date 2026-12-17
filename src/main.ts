import { AudioEngine } from './audio/audio';
import { createGame, loadFromSlot } from './sim/game';
import type { GameConfig } from './sim/types';
import type { World } from './sim/world';
import { GameSession, type Settings } from './ui/game';
import { Menus } from './ui/menus';
import './ui/style.css';

const SETTINGS_KEY = 'antEmpire.settings';
const DEFAULTS: Settings = { master: 0.8, music: 0.5, sfx: 0.8, ambient: 0.5, edgeScroll: true, scrollSpeed: 1, showHints: true, simpleMouse: true };

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* storage unavailable */
  }
  return { ...DEFAULTS };
}

export class App {
  settings = loadSettings();
  audio = new AudioEngine({ master: this.settings.master, music: this.settings.music, sfx: this.settings.sfx, ambient: this.settings.ambient });
  menus: Menus | null = null;
  session: GameSession | null = null;

  constructor(private root: HTMLElement) {
    this.showMenu();
  }

  saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  applyAudio() {
    const s = this.settings;
    this.audio.vol = { master: s.master, music: s.music, sfx: s.sfx, ambient: s.ambient };
    this.audio.applyVolumes();
  }

  showMenu() {
    this.session?.destroy();
    this.session = null;
    this.menus?.destroy();
    this.menus = new Menus(this.root, {
      settings: this.settings,
      saveSettings: () => this.saveSettings(),
      applyAudio: () => this.applyAudio(),
      startGame: (cfg) => this.start(createGame(cfg)),
      loadSlot: (i) => {
        const w = loadFromSlot(i);
        if (w) this.start(w);
      },
      uiSound: () => {
        this.audio.start();
        this.audio.play('click');
      },
    });
  }

  start(world: World) {
    this.menus?.destroy();
    this.menus = null;
    this.session?.destroy();
    this.audio.start();
    this.session = new GameSession(this.root, world, {
      audio: this.audio,
      settings: this.settings,
      saveSettings: () => this.saveSettings(),
      quitToMenu: () => this.showMenu(),
      restart: (w) => this.start(w),
    });
  }

  startConfig(cfg: GameConfig) {
    this.start(createGame(cfg));
  }
}

const el = document.getElementById('app');
if (el) {
  const app = new App(el);
  // Handy hook for automated browser tests and debugging.
  (window as unknown as { antEmpire: App }).antEmpire = app;
}
