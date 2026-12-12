import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { closeSettings, openSettings } from './helpers.ts';

// The test browser has no GPU: its software 3D makes every texture upload a
// long task that a real GPU does not have (checked by hand on the phone).
// Here 3D is off: this measures our own code on the interface thread, and
// checks the flat fallback.
test.use({ launchOptions: { args: ['--disable-webgl', '--disable-3d-apis'] } });

const status = (page: Page) => page.getByTestId('texture-status');

async function waitForTexture(page: Page): Promise<void> {
  await expect(status(page)).toContainText(/Calculée en|Prête/, { timeout: 30_000 });
}

async function chooseSize(page: Page, px: string): Promise<void> {
  await openSettings(page);
  await page.getByRole('combobox', { name: 'Taille (pixels)' }).selectOption(px);
  await closeSettings(page);
}

const watchLongTasks = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const w = window as unknown as { clapLongTasks: number[]; clapMeasuring: boolean };
    w.clapLongTasks = [];
    w.clapMeasuring = false;
    new PerformanceObserver((list) => {
      if (!w.clapMeasuring) return;
      for (const e of list.getEntries()) w.clapLongTasks.push(e.duration);
    }).observe({ type: 'longtask', buffered: false });
  });
};

async function measureSizeChange(page: Page, px: string): Promise<number[]> {
  await page.evaluate(() => {
    (window as unknown as { clapMeasuring: boolean }).clapMeasuring = true;
  });
  await chooseSize(page, px);
  await expect(status(page)).toContainText(`${px} px)`, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  return page.evaluate(() => (window as unknown as { clapLongTasks: number[] }).clapLongTasks);
}

test('the flat fallback works, with no long task while a 1024 px texture is computed and shown', async ({ page }) => {
  await watchLongTasks(page);
  await page.goto('./');
  await waitForTexture(page);
  await expect(status(page)).toContainText('Aperçu : 3D indisponible, vue à plat', { timeout: 30_000 });
  await expect(page.getByRole('img', { name: 'Aperçu à plat de la texture' })).toBeVisible();
  await page.waitForTimeout(1000);
  const tasks = await measureSizeChange(page, '1024');
  console.log(`Long tasks, 1024 px (${page.viewportSize()?.width} px): ${tasks.map((t) => Math.round(t)).join(', ') || 'none'}`);
  expect(tasks.filter((t) => t > 50)).toEqual([]);
});
