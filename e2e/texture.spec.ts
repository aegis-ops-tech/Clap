import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { TEXTURE_REFERENCES } from '../src/modules/texture/reference.ts';
import { expect, test } from './fixtures.ts';
import { closeSettings, isPhoneWidth, openSettings } from './helpers.ts';

const status = (page: Page) => page.getByTestId('texture-status');

async function waitForTexture(page: Page): Promise<void> {
  await expect(status(page)).toContainText(/Calculée en|Prête/, { timeout: 30_000 });
}

async function chooseSize(page: Page, px: string): Promise<void> {
  await openSettings(page);
  await page.getByRole('combobox', { name: 'Taille (pixels)' }).selectOption(px);
  await closeSettings(page);
}

test('the workshop computes a texture in a worker and shows it in 3D (or flat)', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('tab', { name: 'Textures' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('radio', { name: 'Pierre', exact: true })).toHaveAttribute('aria-checked', 'true');
  await waitForTexture(page);
  // The 3D preview uses WebGPU or WebGL 2; with neither, a flat view.
  await expect(status(page)).toContainText(/Aperçu : (WebGPU|WebGL 2|3D indisponible, vue à plat)/, { timeout: 30_000 });
  await expect(page.getByRole('img', { name: /Aperçu (de la texture sur une sphère|à plat)/ })).toBeVisible();
  await page.getByRole('button', { name: 'Cube', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cube', exact: true })).toHaveAttribute('aria-pressed', 'true');
  if (!isPhoneWidth(page)) {
    // Computer: separate maps and the 3 × 3 repetition.
    for (const name of ['Couleur', 'Normales', 'Relief', 'Rugosité']) await expect(page.getByRole('img', { name: `Carte : ${name}` })).toBeVisible();
    await expect(page.getByRole('img', { name: /Répétition 3 × 3/ })).toBeVisible();
  }
});

test('the worker gives the reference fingerprint of each material (seed 7, 256 px)', async ({ page }) => {
  await page.goto('./');
  await waitForTexture(page);
  await openSettings(page);
  await page.getByRole('textbox', { name: 'Graine' }).fill('00000007');
  await page.getByRole('combobox', { name: 'Taille (pixels)' }).selectOption('256');
  await closeSettings(page);
  const hash = page.getByTestId('texture-hash');
  await expect(hash).toHaveAttribute('title', TEXTURE_REFERENCES['texture.stone']?.['default'] ?? '', { timeout: 30_000 });
  // Another material keeps the size and the seed.
  for (const [label, id] of [['Pelage', 'texture.fur'], ['Eau', 'texture.water']] as const) {
    await page.getByRole('radio', { name: label, exact: true }).click();
    await expect(hash).toHaveAttribute('title', TEXTURE_REFERENCES[id]?.['default'] ?? '', { timeout: 30_000 });
  }
});

test('a 1024 px texture shows its computing time (goal: less than 3 s on a computer)', async ({ page }) => {
  await page.goto('./');
  await waitForTexture(page);
  await chooseSize(page, '1024');
  await expect(status(page)).toContainText('1024 px)', { timeout: 30_000 });
  const text = (await status(page).textContent()) ?? '';
  const m = /Calculée en ([\d,]+) (ms|s)/.exec(text);
  expect(m, text).not.toBeNull();
  const ms = m ? Number(m[1]?.replace(',', '.')) * (m[2] === 's' ? 1000 : 1) : Infinity;
  console.log(`Texture 1024 px (${page.viewportSize()?.width} px wide): ${ms} ms`);
  if (!isPhoneWidth(page)) expect(ms).toBeLessThan(3000);
});

test('presets, eight variants and picking one', async ({ page }) => {
  await page.goto('./');
  await waitForTexture(page);
  await page.getByRole('radio', { name: 'Bois', exact: true }).click();
  await waitForTexture(page);
  const variants = page.getByRole('button', { name: /^Variante \d$/ });
  await expect(variants).toHaveCount(8);
  // Every thumbnail gets computed.
  await expect(page.locator('.variant-grid canvas')).toHaveCount(8, { timeout: 30_000 });
  await openSettings(page);
  const seedBefore = await page.getByRole('textbox', { name: 'Graine' }).inputValue();
  await page.getByRole('button', { name: 'Chêne brut' }).click();
  await expect(page.getByRole('spinbutton', { name: 'Planches' }).or(page.getByRole('slider', { name: /^Planches/ }))).toHaveValue('0');
  await closeSettings(page);
  await variants.nth(2).click();
  await openSettings(page);
  await expect(page.getByRole('textbox', { name: 'Graine' })).not.toHaveValue(seedBefore);
  await closeSettings(page);
  await waitForTexture(page);
  await page.getByRole('button', { name: 'Autres variantes' }).click();
  await expect(page.locator('.variant-grid canvas')).toHaveCount(8, { timeout: 30_000 });
});

test('library: save, rename, keep after reload, open and delete', async ({ page }) => {
  await page.goto('./');
  await waitForTexture(page);
  await page.getByRole('radio', { name: 'Écailles', exact: true }).click();
  await waitForTexture(page);
  await page.getByRole('button', { name: 'Enregistrer dans la bibliothèque' }).click();
  const lib = page.getByRole('region', { name: 'Bibliothèque' });
  const name = lib.getByRole('textbox', { name: /^Nom de la texture/ });
  await expect(name).toHaveValue('Écailles');
  await name.fill('Peau de dragon');
  await name.press('Enter');
  await page.waitForTimeout(800); // autosave
  await page.reload();
  await expect(lib.getByRole('textbox', { name: /^Nom de la texture/ })).toHaveValue('Peau de dragon');
  // Open it from another material.
  await expect(page.getByRole('radio', { name: 'Écailles', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Sable', exact: true }).click();
  await lib.getByRole('button', { name: 'Ouvrir « Peau de dragon »' }).click();
  await expect(page.getByRole('radio', { name: 'Écailles', exact: true })).toHaveAttribute('aria-checked', 'true');
  await lib.getByRole('button', { name: 'Supprimer « Peau de dragon »' }).click();
  await expect(lib.getByText('Aucune texture enregistrée.', { exact: false })).toBeVisible();
});

test('export: one PNG map, then the four maps in a .zip', async ({ page }) => {
  await page.goto('./');
  await waitForTexture(page);
  await chooseSize(page, '256');
  await expect(status(page)).toContainText(/Calculée en .* \(256 px\)/, { timeout: 30_000 });
  const menu = page.locator('summary', { hasText: 'Exporter en PNG' });
  await menu.click();
  const [png] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Relief (16 bits)' }).click()]);
  expect(png.suggestedFilename()).toMatch(/^Pierre-[0-9A-F]{8}-relief\.png$/);
  const bytes = readFileSync(await png.path());
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  // 16-bit grey, 256 × 256.
  expect(bytes.readUInt32BE(16)).toBe(256);
  expect(bytes[24]).toBe(16);
  await menu.click();
  const [zip] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Les 4 cartes (.zip)' }).click()]);
  expect(zip.suggestedFilename()).toMatch(/\.zip$/);
  const z = readFileSync(await zip.path());
  const text = z.toString('latin1');
  for (const part of ['couleur', 'normales', 'relief', 'rugosite']) expect(text).toContain(`-${part}.png`);
});

test('3D: sending a new 1024 px texture to the GPU costs our code less than 50 ms', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { clapGlMs: number };
    w.clapGlMs = 0;
    const proto = WebGL2RenderingContext.prototype as unknown as Record<string, unknown>;
    for (const name of Object.getOwnPropertyNames(proto)) {
      const d = Object.getOwnPropertyDescriptor(proto, name);
      if (!d || typeof d.value !== 'function') continue;
      const f = d.value as (...a: unknown[]) => unknown;
      proto[name] = function (this: unknown, ...a: unknown[]) {
        const t = performance.now();
        try {
          return f.apply(this, a);
        } finally {
          w.clapGlMs += performance.now() - t;
        }
      };
    }
  });
  await page.goto('./');
  await waitForTexture(page);
  await expect(status(page)).toContainText(/Aperçu : (WebGPU|WebGL 2|3D indisponible)/, { timeout: 30_000 });
  test.skip(!(await status(page).textContent())?.includes('WebGL 2'), 'Measured on the WebGL 2 path.');
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    (window as unknown as { clapGlMs: number }).clapGlMs = 0;
  });
  await chooseSize(page, '1024');
  await expect(status(page)).toContainText('1024 px)', { timeout: 30_000 });
  await page.waitForTimeout(1500);
  const ms = await page.evaluate(() => (window as unknown as { clapGlMs: number }).clapGlMs);
  console.log(`WebGL calls for a new 1024 px texture: ${Math.round(ms)} ms`);
  expect(ms).toBeLessThan(50);
});

test('with reduced motion the preview stays still, and turns when dragged', async ({ page }) => {
  await page.goto('./');
  await waitForTexture(page);
  await expect(status(page)).toContainText(/Aperçu : (WebGPU|WebGL 2|3D indisponible)/, { timeout: 30_000 });
  const canvas = page.locator('.viewer-canvas');
  test.skip(await canvas.isHidden(), 'flat fallback: nothing turns');
  await page.waitForTimeout(1500);
  const still = await canvas.screenshot();
  await page.waitForTimeout(700);
  expect((await canvas.screenshot()).equals(still)).toBe(true);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 20, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await canvas.screenshot()).equals(still), { timeout: 20_000 }).toBe(false);
});

test.describe('with motion allowed', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('the preview turns by itself', async ({ page }) => {
    await page.goto('./');
    await waitForTexture(page);
    await expect(status(page)).toContainText(/Aperçu : (WebGPU|WebGL 2|3D indisponible)/, { timeout: 30_000 });
    const canvas = page.locator('.viewer-canvas');
    test.skip(await canvas.isHidden(), 'flat fallback: nothing turns');
    const first = await canvas.screenshot();
    await expect.poll(async () => (await canvas.screenshot()).equals(first), { timeout: 20_000 }).toBe(false);
  });
});
