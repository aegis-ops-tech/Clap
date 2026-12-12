import { expect, test } from './fixtures.ts';

test('is installable: manifest and icons are served by the app itself', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('./manifest.webmanifest');
  const res = await request.get('manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const manifest = (await res.json()) as { name: string; display: string; start_url: string; icons: { src: string; sizes: string; purpose: string }[] };
  expect(manifest.name).toBe('Clap');
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('./');
  expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    const img = await request.get(icon.src);
    expect(img.ok(), icon.src).toBe(true);
    expect(img.headers()['content-type']).toContain('image/png');
  }
});

test('the page carries a Content Security Policy that blocks other origins', async ({ page }) => {
  await page.goto('./');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("connect-src 'self'");
});

test('opens with the network cut, after a first visit', async ({ page, context }) => {
  await page.goto('./');
  // Wait until the service worker controls the page and has cached the app.
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.ready;
    return reg.active !== null && navigator.serviceWorker.controller !== null;
  });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Créer' })).toBeVisible();
  await page.getByRole('button', { name: 'Son', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Son' })).toBeVisible();
  // A fresh tab, still offline, also opens.
  const second = await context.newPage();
  await second.goto('./');
  await expect(second.getByRole('heading', { level: 1, name: 'Créer' })).toBeVisible();
  await second.close();
  await context.setOffline(false);
});
