import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { closeSettings, isPhoneWidth, openSettings } from './helpers.ts';

const status = (page: Page) => page.getByTestId('env-status');
const hash = (page: Page) => page.getByTestId('env-hash');

async function openEnvironments(page: Page): Promise<void> {
  await page.goto('./');
  await page.getByRole('tab', { name: 'Décors' }).click();
  await expect(page.getByRole('tab', { name: 'Décors' })).toHaveAttribute('aria-selected', 'true');
}

async function waitForScene(page: Page): Promise<void> {
  await expect(status(page)).toContainText(/Calculé en|Prêt/, { timeout: 60_000 });
}

/** Seed 7 at medium quality: the same scene on every machine. */
async function fixScene(page: Page, template: string): Promise<void> {
  const before = await hash(page).getAttribute('title');
  await page.getByRole('radio', { name: template, exact: true }).click();
  await openSettings(page);
  await page.getByRole('combobox', { name: 'Qualité' }).selectOption('medium');
  await page.getByRole('textbox', { name: 'Graine' }).fill('00000007');
  await page.getByRole('textbox', { name: 'Graine' }).press('Enter');
  await closeSettings(page);
  await expect(hash(page)).not.toHaveAttribute('title', before ?? '', { timeout: 60_000 });
  await waitForScene(page);
}

test('the workshop computes a forest in a worker and shows it in 3D (or from above)', async ({ page }) => {
  await openEnvironments(page);
  await waitForScene(page);
  await expect(page.getByRole('radio', { name: 'Forêt', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(status(page)).toContainText(/Vue : (WebGPU|WebGL 2|3D indisponible, vue de dessus)/, { timeout: 30_000 });
  await expect(status(page)).toContainText(/\d+ objets/);
  await expect(page.getByRole('img', { name: /^(Vue 3D du décor|Vue de dessus du décor)/ })).toBeVisible();
  // Eight variants, seen from above.
  await expect(page.getByRole('button', { name: /^Variante \d$/ })).toHaveCount(8);
  await expect(page.getByRole('img', { name: 'Variante 8' })).toBeVisible({ timeout: 60_000 });
  if (!isPhoneWidth(page)) {
    // Computer: top view and the settings of each layer.
    await expect(page.getByRole('img', { name: 'Vue de dessus : carte des biomes' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Végétation' })).toBeChecked();
    await expect(page.getByRole('combobox', { name: 'Texture de la couche Roche' })).toHaveValue('');
  }
});

test('hour and weather apply live, without computing the objects again', async ({ page }) => {
  await openEnvironments(page);
  await waitForScene(page);
  const before = await hash(page).getAttribute('title');
  const hour = page.getByRole('slider', { name: 'Heure' });
  await hour.focus();
  await hour.press('End');
  await expect(page.getByTestId('env-hour')).toHaveText('00 h 00');
  await page.getByRole('radio', { name: 'Neige', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Neige', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(800);
  await expect(hash(page)).toHaveAttribute('title', before ?? '');
  await expect(status(page)).toContainText(/Calculé en|Prêt/);
});

test('every template computes, and a variant can be taken', async ({ page }) => {
  test.setTimeout(180_000);
  await openEnvironments(page);
  await waitForScene(page);
  for (const name of ['Désert', 'Montagne', 'Île', 'Ville', 'Intérieur', 'Forêt']) {
    const before = await hash(page).getAttribute('title');
    await page.getByRole('radio', { name, exact: true }).click();
    await expect(hash(page)).not.toHaveAttribute('title', before ?? '', { timeout: 60_000 });
    await waitForScene(page);
  }
  const before = await hash(page).getAttribute('title');
  await page.getByRole('button', { name: 'Variante 3' }).click();
  await expect(hash(page)).not.toHaveAttribute('title', before ?? '', { timeout: 60_000 });
  await waitForScene(page);
});

test('a preset and an environment of one\'s own can be used', async ({ page }) => {
  await openEnvironments(page);
  await waitForScene(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'Luxuriant' }).click();
  await expect(page.getByRole('slider', { name: /^Végétation/ })).toHaveValue('1.8');
  await closeSettings(page);
  await page.getByRole('button', { name: 'Enregistrer ce décor' }).click();
  await expect(page.getByRole('button', { name: 'Ouvrir « Forêt 1 »' })).toBeVisible();
  await page.getByRole('radio', { name: 'Ville', exact: true }).click();
  await page.getByRole('button', { name: 'Ouvrir « Forêt 1 »' }).click();
  await expect(page.getByRole('radio', { name: 'Forêt', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Supprimer « Forêt 1 »' }).click();
  await expect(page.getByRole('button', { name: 'Ouvrir « Forêt 1 »' })).toHaveCount(0);
});

// SPEC § 5.3b: the final photo. This browser has no WebGPU, so the photo is
// made by the fallback (preview frames accumulated); the path tracer is
// checked on a real device.
test('a final photo is computed, shown and downloaded', async ({ page }) => {
  test.setTimeout(300_000);
  await openEnvironments(page);
  await waitForScene(page);
  await expect(page.getByRole('combobox', { name: 'Taille de la photo' })).toHaveValue(isPhoneWidth(page) ? '720p' : '1080p');
  await page.getByRole('combobox', { name: 'Taille de la photo' }).selectOption('720p');
  await expect(page.getByRole('radio', { name: 'Brouillon' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Prendre la photo finale' }).click();
  await expect(page.getByTestId('photo-status')).toContainText('images de l’aperçu cumulées');
  await expect(page.getByTestId('photo-done')).toContainText('1280 × 720, 16 passes', { timeout: 240_000 });
  const photo = page.getByRole('img', { name: 'Photo finale du décor, 1280 × 720' });
  await expect(photo).toBeVisible();
  expect(await photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1280);
  await expect(page.getByTestId('photo-message')).toHaveText('Sans lancer de rayons : WebGPU indisponible sur ce navigateur. Photo faite par images cumulées.');
  // A real picture, the right way up: varied, neither black nor white, sky (brighter, bluer) at the top.
  const look = await photo.evaluate((img: HTMLImageElement) => {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.drawImage(img, 0, 0);
    const band = (y0: number, y1: number) => {
      const d = g.getImageData(0, Math.round(y0 * c.height), c.width, Math.round((y1 - y0) * c.height)).data;
      let lum = 0;
      let blue = 0;
      let sq = 0;
      const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) {
        const l = 0.2126 * (d[i] as number) + 0.7152 * (d[i + 1] as number) + 0.0722 * (d[i + 2] as number);
        lum += l;
        sq += l * l;
        blue += (d[i + 2] as number) - (d[i] as number);
      }
      return { mean: lum / n, sd: Math.sqrt(Math.max(0, sq / n - (lum / n) ** 2)), blue: blue / n };
    };
    return { all: band(0, 1), top: band(0, 0.1), bottom: band(0.9, 1) };
  });
  expect(look.all.mean).toBeGreaterThan(30);
  expect(look.all.mean).toBeLessThan(230);
  expect(look.all.sd).toBeGreaterThan(8);
  expect(look.top.mean).toBeGreaterThan(look.bottom.mean);
  expect(look.top.blue).toBeGreaterThan(look.bottom.blue);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger la photo' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^clap-foret-[0-9A-F]{8}-720p\.png$/);
  // Another photo can be taken: the preview is back.
  await expect(page.getByRole('button', { name: 'Prendre la photo finale' })).toBeEnabled();
});

test('a photo can be stopped', async ({ page }) => {
  test.skip(isPhoneWidth(page), 'one width is enough');
  test.setTimeout(180_000);
  await openEnvironments(page);
  await waitForScene(page);
  await page.getByRole('combobox', { name: 'Taille de la photo' }).selectOption('720p');
  await page.getByRole('radio', { name: 'Finale' }).click();
  await page.getByRole('button', { name: 'Prendre la photo finale' }).click();
  await expect(page.getByTestId('photo-status')).toContainText(/Passe [1-9]/, { timeout: 120_000 });
  await page.getByRole('button', { name: 'Arrêter la photo' }).click();
  await expect(page.getByTestId('photo-message')).toHaveText('Photo arrêtée.');
  await expect(page.getByRole('button', { name: 'Prendre la photo finale' })).toBeEnabled();
  await expect(page.getByTestId('photo-done')).toHaveCount(0);
});

// SPEC § 5.3: reference images of the six templates, compared with a
// tolerance. Drawn in software here (no GPU), on one width.
test.describe('reference images', () => {
  test.skip(({ viewport }) => viewport?.width !== 1366, 'one width is enough for the images');
  for (const [name, file] of [
    ['Forêt', 'foret'],
    ['Désert', 'desert'],
    ['Montagne', 'montagne'],
    ['Île', 'ile'],
    ['Ville', 'ville'],
    ['Intérieur', 'interieur'],
  ] as const) {
    test(`${name} looks like its reference image`, async ({ page }) => {
      test.setTimeout(120_000);
      await openEnvironments(page);
      await waitForScene(page);
      await fixScene(page, name);
      const view = page.getByRole('img', { name: /^Vue 3D du décor/ });
      await expect(view).toBeVisible({ timeout: 30_000 });
      // Textures arrive after the objects: wait until two pictures in a row match.
      await expect(view).toHaveScreenshot(`decor-${file}.png`, { maxDiffPixelRatio: 0.01, timeout: 30_000 });
    });
  }
});

// SPEC § 5.3: 30 frames a second at medium quality on the simulated phone.
// This browser draws 3D in software, so the frame rate here says nothing of a
// phone's GPU; what is measured is the work on the interface thread per
// frame (choosing levels of detail, Three.js preparing the draw calls), with
// the processor slowed down 4 times. The real rate is shown on screen
// ("images/s") for the check on the phone.
test.describe('frame budget', () => {
  test.skip(({ viewport }) => viewport?.width !== 390, 'phone profile only');
  // The CI machine draws 3D in software on two shared cores: slowed 4 times,
  // it cannot draw a frame in time, so the gestures never get through.
  // Measured by `pnpm e2e` on the development machine (see PROGRESS).
  test.skip(Boolean(process.env['CI']), 'measured locally, not on the shared CI runner');
  test.use({ reducedMotion: 'no-preference' });

  test('a frame costs less than 33 ms of interface work, processor slowed 4×; building the scene stays under 50 ms', async ({ page }) => {
    test.setTimeout(150_000);
    await openEnvironments(page);
    await waitForScene(page);
    await fixScene(page, 'Forêt');
    const fps = page.getByTestId('env-fps');
    await expect(fps).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(3000);
    // Building the forest's objects and ground on the interface thread (normal speed).
    const build = Number(await fps.getAttribute('data-build-ms'));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => {
      const w = window as unknown as { clapLongTasks: number[] };
      w.clapLongTasks = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.clapLongTasks.push(e.duration);
      }).observe({ type: 'longtask', buffered: false });
    });
    // Explore: turn with a finger-like drag for a few seconds.
    const box = await page.getByRole('img', { name: /^Vue 3D du décor/ }).boundingBox();
    if (!box) throw new Error('no 3D view');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let k = 0; k < 40; k++) {
      await page.mouse.move(box.x + box.width / 2 + Math.sin(k / 6) * 80, box.y + box.height / 2 + Math.cos(k / 9) * 30);
      await page.waitForTimeout(60);
    }
    await page.mouse.up();
    await page.waitForTimeout(2500);
    const cpu = Number(await fps.getAttribute('data-cpu-ms'));
    const tasks = await page.evaluate(() => (window as unknown as { clapLongTasks: number[] }).clapLongTasks);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    // Long tasks are reported, not checked: here they are the software GPU's
    // drawing (outside our code, see `cpu`), which a phone's GPU does not have.
    const longest = Math.round(Math.max(0, ...tasks));
    console.log(`Scene built in ${build} ms; interface work per frame, processor ÷4: ${cpu} ms; ${await fps.textContent()}; ${tasks.length} long tasks of the software GPU, longest ${longest} ms`);
    expect(build).toBeGreaterThan(0);
    expect(build).toBeLessThan(50);
    expect(cpu).toBeGreaterThan(0);
    expect(cpu).toBeLessThan(33);
  });
});
