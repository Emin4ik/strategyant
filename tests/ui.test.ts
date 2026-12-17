// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';

// happy-dom has no canvas backend, so give the renderer a context that accepts every call.
function fakeContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop() {} };
  const target: Record<string | symbol, unknown> = {
    canvas: null,
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    createPattern: () => ({}),
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    measureText: (t: string) => ({ width: t.length * 6 }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      return () => undefined;
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = function () {
    return fakeContext();
  } as unknown as HTMLCanvasElement['getContext'];
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
});

describe('app shell', () => {
  it('shows the main menu, starts a skirmish and plays', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    const { App } = await import('../src/main');
    const app = new App(document.getElementById('root')!);
    const buttons = [...document.querySelectorAll('[data-a]')].map((b) => b.getAttribute('data-a'));
    expect(buttons).toEqual(expect.arrayContaining(['skirmish', 'survival', 'load', 'settings']));

    (document.querySelector('[data-a=skirmish]') as HTMLElement).click();
    expect(document.querySelectorAll('[data-f]').length).toBeGreaterThanOrEqual(3);
    (document.querySelector('[data-a=start]') as HTMLElement).click();

    const s = app.session!;
    expect(s).toBeTruthy();
    expect(document.querySelector('[data-test=topbar]')).toBeTruthy();
    for (let i = 0; i < 40; i++) s.step(0.1);
    expect(s.world.time).toBeGreaterThan(3);

    // Select our workers and send them somewhere.
    const workers = s.world.units.filter((u) => u.owner === 0 && u.type === 'worker');
    s.select(workers.map((u) => u.id));
    expect(s.ownSelectedUnits().length).toBe(workers.length);
    s.step(0.1);
    expect(document.querySelectorAll('.cmdcard button').length).toBeGreaterThan(3);

    // The build bar picks a worker by itself and places a Nursery.
    s.select([]);
    const before = s.world.buildings.filter((b) => b.owner === 0).length;
    (document.querySelector('.bbtn[data-b=nursery]') as HTMLElement).click();
    expect(s.ownSelectedUnits().length).toBe(1);
    const p0 = s.world.players[0];
    for (const [dx, dy] of [[160, 0], [-160, 0], [0, 160], [0, -160], [200, 200], [-200, -200]]) {
      s.commandAt(p0.startX + dx, p0.startY + dy, -1, false);
      if (s.world.buildings.filter((b) => b.owner === 0).length > before) break;
    }
    expect(s.world.buildings.filter((b) => b.owner === 0).length).toBeGreaterThan(before);

    // Pause menu opens and closes.
    s.openPause();
    expect(document.body.textContent).toMatch(/Resume/i);
    app.showMenu();
    expect(app.session).toBeNull();
  });
});
