import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { closeSettings, openEngineTab, openSettings, projectsButton, waitForEngine } from './helpers.ts';

test('a first project is created and stays after reload', async ({ page }) => {
  await page.goto('./');
  await expect(projectsButton(page)).toContainText('Mon premier projet');
  await projectsButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Projets' })).toBeVisible();
  await page.getByLabel('Nouveau projet').fill('Le phare');
  await page.getByRole('main').getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(projectsButton(page)).toContainText('Le phare');
  await page.reload();
  await expect(projectsButton(page)).toContainText('Le phare');
  await projectsButton(page).click();
  await expect(page.getByRole('list', { name: 'Mes projets' }).getByRole('listitem')).toHaveCount(2);
});

test('settings are saved automatically and survive a reload', async ({ page }) => {
  await page.goto('./');
  await waitForEngine(page);
  await openSettings(page);
  const seed = page.getByRole('textbox', { name: 'Graine' });
  await seed.fill('00C0FFEE');
  await expect(projectsButton(page)).toHaveAccessibleName(/Enregistré$/);
  await page.reload();
  await openEngineTab(page);
  await openSettings(page);
  await expect(page.getByRole('textbox', { name: 'Graine' })).toHaveValue('00C0FFEE');
});

test('rename, duplicate and delete with confirmation', async ({ page }) => {
  await page.goto('./');
  await projectsButton(page).click();
  const list = page.getByRole('list', { name: 'Mes projets' });
  await list.getByRole('button', { name: 'Renommer' }).click();
  await page.getByLabel('Nouveau nom').fill('Court métrage');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(list.getByRole('heading', { name: 'Court métrage', exact: true })).toBeVisible();
  await list.getByRole('button', { name: 'Dupliquer' }).click();
  const copy = list.getByRole('listitem', { name: 'Court métrage (copie)' });
  await expect(copy).toBeVisible();
  await copy.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await copy.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
});

test('export, delete, then import gives back the same project', async ({ page }) => {
  await page.goto('./');
  await waitForEngine(page);
  await openSettings(page);
  await page.getByRole('textbox', { name: 'Graine' }).fill('12345678');
  await expect(projectsButton(page)).toHaveAccessibleName(/Enregistré$/);
  await closeSettings(page);
  await projectsButton(page).click();
  const list = page.getByRole('list', { name: 'Mes projets' });
  await list.getByRole('button', { name: 'Renommer' }).click();
  await page.getByLabel('Nouveau nom').fill('Aller-retour');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(list.getByRole('heading', { name: 'Aller-retour' })).toBeVisible();

  const exportOnce = async (): Promise<Buffer> => {
    const [download] = await Promise.all([page.waitForEvent('download'), list.getByRole('button', { name: 'Exporter' }).first().click()]);
    expect(download.suggestedFilename()).toBe('Aller-retour.clap');
    return readFileSync(await download.path());
  };
  const first = await exportOnce();
  const path = test.info().outputPath('projet.clap');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(path, first);

  // Deleting the only project opens a fresh one.
  await list.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await list.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(list.getByRole('listitem', { name: 'Mon premier projet' })).toBeVisible();
  await expect(list.getByRole('listitem', { name: 'Aller-retour' })).toHaveCount(0);

  await page.getByLabel('Choisir un fichier .clap').setInputFiles(path);
  await expect(page.getByRole('status').filter({ hasText: 'importé' })).toBeVisible();
  const imported = list.getByRole('listitem', { name: 'Aller-retour' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await imported.getByRole('button', { name: 'Ouvrir' }).click();
  await openEngineTab(page);
  await openSettings(page);
  await expect(page.getByRole('textbox', { name: 'Graine' })).toHaveValue('12345678');
  await closeSettings(page);

  // Same project, byte for byte.
  await projectsButton(page).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    list.getByRole('listitem', { name: 'Aller-retour' }).getByRole('button', { name: 'Exporter' }).click(),
  ]);
  expect(readFileSync(await download.path()).equals(first)).toBe(true);
});

test('a foreign file is refused with a clear message', async ({ page }) => {
  await page.goto('./');
  await projectsButton(page).click();
  await page.getByLabel('Choisir un fichier .clap').setInputFiles({ name: 'faux.clap', mimeType: 'application/zip', buffer: Buffer.from('pas un projet') });
  await expect(page.getByRole('alert')).toContainText('archive ZIP');
});

test('projects open with the network cut', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await projectsButton(page).click();
  await page.getByLabel('Nouveau projet').fill('Hors ligne');
  await page.getByRole('main').getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(projectsButton(page)).toContainText('Hors ligne');
  await context.setOffline(true);
  await page.reload();
  await expect(projectsButton(page)).toContainText('Hors ligne');
  await waitForEngine(page);
  await context.setOffline(false);
});
