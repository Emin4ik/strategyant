import { expect, test, type Page } from '@playwright/test';

type Hook = {
  session: null | {
    world: { time: number; units: { id: number; owner: number; type: string; x: number; y: number }[]; players: { stats: { gathered: number } }[] };
    select(ids: number[]): void;
  };
};

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `screenshots/${name}.jpg`, type: 'jpeg', quality: 70 });
}

test('menu → skirmish → gather and fight', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('/');
  await expect(page.locator('[data-a=skirmish]')).toBeVisible();
  await shot(page, '01-main-menu');

  await page.locator('[data-a=skirmish]').click();
  await expect(page.locator('[data-f]').first()).toBeVisible();
  await page.locator('[data-a=add]').click();
  await shot(page, '02-setup');
  await page.locator('[data-a=start]').click();

  await expect(page.locator('[data-test=topbar]')).toBeVisible();
  await page.waitForTimeout(4000);
  await shot(page, '03-game-start');

  // Select the starting soldiers by box-dragging over the base, then check the HUD reacts.
  const box = await page.locator('#view').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  await shot(page, '04-selection');

  // Build menu for a single worker.
  const wid = await page.evaluate(() => {
    const a = (window as unknown as { antEmpire: Hook }).antEmpire;
    const w = a.session!.world.units.find((u) => u.owner === 0 && u.type === 'worker');
    if (w) a.session!.select([w.id]);
    return w?.id ?? -1;
  });
  expect(wid).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  await page.keyboard.press('b');
  await page.waitForTimeout(300);
  await shot(page, '05-build-menu');
  await page.keyboard.press('Escape'); // back from the build page

  // The always-visible build bar: pick a Nursery and hover a spot to place it.
  await expect(page.locator('.bbtn[data-b=nursery]')).toBeVisible();
  await page.locator('.bbtn[data-b=nursery]').click();
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.42, { steps: 4 });
  await page.waitForTimeout(300);
  await shot(page, '05b-build-bar');
  await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.42);
  await page.keyboard.press('Escape');

  // Let the colonies grow.
  await page.waitForTimeout(15000);
  const state = await page.evaluate(() => {
    const a = (window as unknown as { antEmpire: Hook }).antEmpire;
    const w = a.session!.world;
    return { time: w.time, gathered: w.players[0].stats.gathered };
  });
  expect(state.time).toBeGreaterThan(12);
  expect(state.gathered).toBeGreaterThan(0);
  await shot(page, '06-twenty-seconds');
  await page.evaluate(() => {
    const a = (window as unknown as { antEmpire: { session: { cam: { zoom: number } } } }).antEmpire;
    a.session.cam.zoom = 1.7;
  });
  await page.waitForTimeout(600);
  await shot(page, '06b-closeup');

  // Pause menu.
  await page.locator('[data-act=menu]').click();
  await page.waitForTimeout(300);
  await shot(page, '07-pause');

  // Fast-forward four minutes with the map revealed to look at a grown rival colony and a fight.
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    type W = { revealAll: boolean; update(): void; events: unknown[]; players: { startX: number; startY: number }[] };
    const a = (window as unknown as { antEmpire: { session: { world: W; cam: { x: number; y: number; zoom: number } } } }).antEmpire;
    const w = a.session.world;
    w.revealAll = true;
    for (let i = 0; i < 4800; i++) {
      w.update();
      w.events.length = 0;
    }
    a.session.cam.x = w.players[1].startX;
    a.session.cam.y = w.players[1].startY;
  });
  await page.waitForTimeout(800);
  await shot(page, '08-rival-colony');
  await page.evaluate(() => {
    type U = { owner: number; targetId: number; dead: boolean; x: number; y: number };
    const a = (window as unknown as { antEmpire: { session: { world: { units: U[] }; cam: { x: number; y: number; zoom: number } } } }).antEmpire;
    const fighter = a.session.world.units.find((u) => !u.dead && u.owner >= 0 && u.targetId > 0);
    if (fighter) {
      a.session.cam.x = fighter.x;
      a.session.cam.y = fighter.y;
      a.session.cam.zoom = 1.4;
    }
  });
  await page.waitForTimeout(800);
  await shot(page, '09-battle');

  expect(errors).toEqual([]);
});
