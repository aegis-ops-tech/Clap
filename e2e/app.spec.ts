import { expect, test } from './fixtures.ts';

const isPhone = (width: number): boolean => width < 768;

test('opens on the Créer section with the app shell', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Clap');
  await expect(page.getByRole('heading', { level: 1, name: 'Créer' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Matière' })).toBeVisible();
  // The preview appears once the 3D (or the flat view) is ready.
  await expect(page.getByRole('img', { name: /Aperçu/ }).first()).toBeVisible({ timeout: 30_000 });
});

test('navigation: bottom bar on phone, side panel on computer', async ({ page }) => {
  await page.goto('./');
  const width = page.viewportSize()?.width ?? 0;
  const nav = await page.getByRole('navigation', { name: 'Sections' }).boundingBox();
  const viewport = page.viewportSize();
  expect(nav).not.toBeNull();
  if (!nav || !viewport) return;
  const inspector = page.getByRole('complementary', { name: 'Réglages' });
  if (isPhone(width)) {
    // Fixed at the bottom, full width.
    expect(Math.round(nav.y + nav.height)).toBe(viewport.height);
    expect(Math.round(nav.width)).toBe(viewport.width);
    await expect(inspector).toBeHidden();
  } else {
    // Left side panel, below the top bar; inspector visible on the right.
    expect(nav.x).toBe(0);
    expect(nav.width).toBeLessThan(400);
    expect(nav.height).toBeGreaterThan(viewport.height / 2);
    await expect(inspector).toBeVisible();
    const box = await inspector.boundingBox();
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(viewport.width);
  }
});

test('switching sections updates the page', async ({ page }) => {
  await page.goto('./');
  for (const label of ['Personnages', 'Scénario', 'Son', 'Montage', 'Créer']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
  }
  await page.getByRole('button', { name: 'Scénario', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Texte du scénario' })).toBeVisible();
});

test('touch targets are at least 44 px tall', async ({ page }) => {
  await page.goto('./');
  const buttons = page.locator('nav button, .theme-toggle');
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const box = await buttons.nth(i).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test('no horizontal scrolling', async ({ page }) => {
  await page.goto('./');
  // Wait for the texture workshop (rows of chips, canvases) to be laid out.
  await expect(page.getByTestId('texture-status')).toContainText(/Calculée|Prête/, { timeout: 30_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
  // On a phone, content wider than the screen would widen the whole page
  // (zoomed out) instead of scrolling: the page must keep the screen width.
  expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(page.viewportSize()?.width);
});

test('light and dark themes, remembered after reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  const toggle = page.getByRole('button', { name: /Changer de thème/ });
  await toggle.click(); // automatic → light
  await toggle.click(); // light → dark
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(15, 13, 34)');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await toggle.click(); // dark → automatic (system is light)
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('follows the system theme in automatic mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('phone: the settings drawer opens and closes by dragging its handle', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, 'The drawer only exists on phones.');
  await page.goto('./');
  const handle = page.locator('.drawer-handle');
  await expect(handle).toHaveAttribute('aria-expanded', 'false');
  const drag = async (dy: number): Promise<void> => {
    const box = await handle.boundingBox();
    if (!box) throw new Error('no handle');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy, { steps: 5 });
    await page.mouse.up();
  };
  await drag(-150);
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('textbox', { name: 'Graine' })).toBeVisible();
  await drag(150);
  await expect(handle).toHaveAttribute('aria-expanded', 'false');
  // A small move is a tap.
  await handle.click();
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
});
