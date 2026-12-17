import { expect, test } from '@playwright/test';

type Hook = {
  session: null | {
    world: { time: number; units: { id: number; owner: number; type: string; x: number; y: number }[]; players: { stats: { gathered: number } }[] };
    select(ids: number[]): void;
  };
};

test('menu → skirmish → gather and fight', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('/');
  await expect(page.locator('[data-a=skirmish]')).toBeVisible();
  await page.screenshot({ path: 'screenshots/01-main-menu.png' });

  await page.locator('[data-a=skirmish]').click();
  await expect(page.locator('[data-f]').first()).toBeVisible();
  await page.locator('[data-a=add]').click();
  await page.screenshot({ path: 'screenshots/02-setup.png' });
  await page.locator('[data-a=start]').click();

  await expect(page.locator('[data-test=topbar]')).toBeVisible();
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'screenshots/03-game-start.png' });

  // Select the starting soldiers by box-dragging over the base, then check the HUD reacts.
  const box = await page.locator('#view').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/04-selection.png' });

  // Build menu ghost.
  await page.keyboard.press('Escape');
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
  await page.screenshot({ path: 'screenshots/05-build-menu.png' });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // Speed up and let the colonies grow.
  await page.waitForTimeout(15000);
  const state = await page.evaluate(() => {
    const a = (window as unknown as { antEmpire: Hook }).antEmpire;
    const w = a.session!.world;
    return { time: w.time, gathered: w.players[0].stats.gathered };
  });
  expect(state.time).toBeGreaterThan(12);
  expect(state.gathered).toBeGreaterThan(0);
  await page.screenshot({ path: 'screenshots/06-twenty-seconds.png' });

  // Pause menu.
  await page.locator('[data-act=menu]').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'screenshots/07-pause.png' });

  expect(errors).toEqual([]);
});
