import { TEST_NOISE_REFERENCE } from '../src/modules/test-noise/reference.ts';
import { expect, test } from './fixtures.ts';
import { closeSettings, deviceButton, openSettings, setRange, waitForEngine } from './helpers.ts';

const formatSeed = (n: number): string => n.toString(16).toUpperCase().padStart(8, '0');

test('the worker gives the reference fingerprint', async ({ page }) => {
  await page.goto('./');
  await waitForEngine(page);
  await openSettings(page);
  await page.getByRole('textbox', { name: 'Graine' }).fill(formatSeed(TEST_NOISE_REFERENCE.seed));
  await setRange(page, 'Taille', 0); // 64
  await setRange(page, 'Niveaux de détail', TEST_NOISE_REFERENCE.settings.octaves - 1);
  await closeSettings(page);
  await expect(page.getByTestId('engine-hash')).toHaveAttribute('title', TEST_NOISE_REFERENCE.content, { timeout: 30_000 });
  await expect(page.getByRole('img', { name: /essai du moteur/ })).toBeVisible();
});

test('same seed, same result; a new seed changes it', async ({ page }) => {
  await page.goto('./');
  await waitForEngine(page);
  await openSettings(page);
  await page.getByRole('textbox', { name: 'Graine' }).fill('ABCDEF01');
  await closeSettings(page);
  const hash = page.getByTestId('engine-hash');
  await expect(page.getByRole('status').filter({ hasText: /^Terminé/ })).toBeVisible();
  await expect.poll(async () => hash.getAttribute('title')).not.toBeNull();
  await page.waitForTimeout(400);
  await waitForEngine(page);
  const first = await hash.getAttribute('title');
  // Going back to a seed already computed reuses the cache.
  await openSettings(page);
  await page.getByRole('textbox', { name: 'Graine' }).fill('ABCDEF02');
  await expect(hash).not.toHaveAttribute('title', first ?? '');
  await page.getByRole('textbox', { name: 'Graine' }).fill('ABCDEF01');
  await expect(page.getByRole('status').filter({ hasText: 'repris du cache' })).toBeVisible();
  await expect(hash).toHaveAttribute('title', first ?? '');
  // "Recalculer" really computes again in the worker, with the same result.
  await closeSettings(page);
  await page.getByRole('button', { name: 'Recalculer' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Terminé en/ })).toBeVisible();
  await expect(hash).toHaveAttribute('title', first ?? '');
  await openSettings(page);
  await page.getByRole('button', { name: 'Tirer une nouvelle graine' }).click();
  await closeSettings(page);
  await expect(hash).not.toHaveAttribute('title', first ?? '', { timeout: 30_000 });
});

test('the seed lock prevents drawing a new seed', async ({ page }) => {
  await page.goto('./');
  await openSettings(page);
  await page.getByRole('button', { name: 'Verrouiller la graine' }).click();
  await expect(page.getByRole('button', { name: 'Tirer une nouvelle graine' })).toBeDisabled();
  await expect(page.getByRole('textbox', { name: 'Graine' })).toHaveAttribute('readonly', '');
  await page.getByRole('button', { name: 'Déverrouiller la graine' }).click();
  await expect(page.getByRole('button', { name: 'Tirer une nouvelle graine' })).toBeEnabled();
});

test('an invalid seed is explained and not applied', async ({ page }) => {
  await page.goto('./');
  await openSettings(page);
  await page.getByRole('textbox', { name: 'Graine' }).fill('XYZ');
  await expect(page.getByText('De 1 à 8 caractères parmi 0-9 et A-F.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Graine' })).toHaveAttribute('aria-invalid', 'true');
});

test('a heavy computation can be cancelled, then the engine works again', async ({ page }) => {
  await page.goto('./');
  await waitForEngine(page);
  await openSettings(page);
  await setRange(page, 'Taille', 31); // 2048 px
  await setRange(page, 'Niveaux de détail', 9); // 10 octaves
  await closeSettings(page);
  await expect(page.getByRole('status').filter({ hasText: 'Calcul en cours' })).toBeVisible();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Calcul annulé.' })).toBeVisible();
  await openSettings(page);
  await setRange(page, 'Taille', 0);
  await closeSettings(page);
  await waitForEngine(page);
});

test('the interface stays fluid during a heavy computation (no task over 50 ms)', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { clapLongTasks: number[]; clapMeasuring: boolean };
    w.clapLongTasks = [];
    w.clapMeasuring = false;
    new PerformanceObserver((list) => {
      if (!w.clapMeasuring) return;
      for (const e of list.getEntries()) w.clapLongTasks.push(e.duration);
    }).observe({ type: 'longtask', buffered: false });
  });
  await page.goto('./');
  // The measure means nothing if the browser does not report long tasks.
  expect(await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('longtask'))).toBe(true);
  await waitForEngine(page);
  await openSettings(page);
  await page.evaluate(() => {
    (window as unknown as { clapMeasuring: boolean }).clapMeasuring = true;
  });
  await page.getByRole('button', { name: 'Lourd' }).click();
  await closeSettings(page);
  await expect(page.getByRole('status').filter({ hasText: 'Calcul en cours' })).toBeVisible();
  await waitForEngine(page);
  const tasks = await page.evaluate(() => (window as unknown as { clapLongTasks: number[] }).clapLongTasks);
  expect(tasks, `long tasks: ${tasks.join(', ')}`).toEqual([]);
});

test('the device screen shows capabilities, storage and the cache', async ({ page }) => {
  await page.goto('./');
  await waitForEngine(page);
  await deviceButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cet appareil' })).toBeVisible();
  await expect(page.getByText('Choix appliqués')).toBeVisible();
  await expect(page.getByText('Système de fichiers privé (OPFS)')).toBeVisible();
  await page.getByRole('button', { name: 'Vider le cache des calculs' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Cache vidé \(1 résultat\)/ })).toBeVisible();
  await page.getByRole('button', { name: 'Vider le cache des calculs' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'déjà vide' })).toBeVisible();
});
