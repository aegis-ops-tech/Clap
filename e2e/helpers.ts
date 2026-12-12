import { expect, type Page } from '@playwright/test';

export const isPhoneWidth = (page: Page): boolean => (page.viewportSize()?.width ?? 0) < 768;

/** Opens the settings: the drawer on a phone, the side panel is always open on a computer. */
export async function openSettings(page: Page): Promise<void> {
  if (!isPhoneWidth(page)) return;
  const drawer = page.getByRole('region', { name: 'Tiroir de réglages' });
  const handle = drawer.locator('.drawer-handle');
  await expect(handle).toBeVisible();
  if ((await handle.getAttribute('aria-expanded')) !== 'true') await handle.click();
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
}

export async function closeSettings(page: Page): Promise<void> {
  if (!isPhoneWidth(page)) return;
  const close = page.getByRole('button', { name: 'Fermer les réglages' });
  if (await close.isVisible()) await close.click();
}

/** Shows the "Essai du moteur" tab of the Créer section. */
export async function openEngineTab(page: Page): Promise<void> {
  const tab = page.getByRole('tab', { name: 'Essai du moteur' });
  await expect(tab).toBeVisible();
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

export async function waitForEngine(page: Page): Promise<void> {
  await openEngineTab(page);
  await expect(page.getByRole('status').filter({ hasText: /^Terminé/ })).toBeVisible({ timeout: 30_000 });
}

export const projectsButton = (page: Page) => page.getByRole('button', { name: /^Projets\./ });
export const deviceButton = (page: Page) => page.getByRole('button', { name: /^Cet appareil/ });

/** Sets a range input with the keyboard: Home, then ArrowRight `steps` times. */
export async function setRange(page: Page, label: string, steps: number): Promise<void> {
  const input = page.getByRole('slider', { name: new RegExp(`^${label}`) });
  await input.focus();
  await input.press('Home');
  for (let i = 0; i < steps; i++) await input.press('ArrowRight');
}
