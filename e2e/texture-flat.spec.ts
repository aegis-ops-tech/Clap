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

test('a 2048 px texture is shown without a long task', async ({ page }) => {
  await watchLongTasks(page);
  await page.goto('./');
  await waitForTexture(page);
  await page.waitForTimeout(1000);
  const tasks = await measureSizeChange(page, '2048');
  console.log(`Long tasks, 2048 px (${page.viewportSize()?.width} px): ${tasks.map((t) => Math.round(t)).join(', ') || 'none'}`);
  expect(tasks.filter((t) => t > 50)).toEqual([]);
});

// SPEC § 4: screenshots compared with a tolerance. The 2D views are
// compared on the canvas's own pixels (not scaled by the page), so they are
// the same on every machine.
test('the stone texture looks the same as the reference screenshot', async ({ page }) => {
  await page.goto('./');
  await waitForTexture(page);
  const hash = page.getByTestId('texture-hash');
  const before = await hash.getAttribute('title');
  await openSettings(page);
  await page.getByRole('textbox', { name: 'Graine' }).fill('00000007');
  await closeSettings(page);
  await expect(hash).not.toHaveAttribute('title', before ?? '', { timeout: 30_000 });
  await expect(status(page)).toContainText(/Calculée en|Prête/, { timeout: 30_000 });
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  const view = wide ? page.getByRole('img', { name: 'Répétition 3 × 3 pour vérifier les raccords' }) : page.getByRole('img', { name: 'Aperçu à plat de la texture' });
  const pixels = async (): Promise<string> => view.evaluate((c) => (c as HTMLCanvasElement).toDataURL('image/png'));
  // Drawn in steps: wait until two reads agree.
  let png = '';
  await expect.poll(async () => {
    const prev = png;
    png = await pixels();
    return png !== '' && png === prev;
  }, { timeout: 15_000, intervals: [300] }).toBe(true);
  expect(Buffer.from(png.split(',')[1] ?? '', 'base64')).toMatchSnapshot('pierre-graine-7.png', { maxDiffPixelRatio: 0.01 });
});
