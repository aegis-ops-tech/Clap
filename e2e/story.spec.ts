import type { Page } from '@playwright/test';
import { exportFountain } from '../src/core/screenplay/fountain.ts';
import { generateScreenplay } from '../src/core/screenplay/samples.ts';
import { expect, test } from './fixtures.ts';
import { isPhoneWidth, projectsButton } from './helpers.ts';

async function openStory(page: Page): Promise<void> {
  await page.goto('./');
  await page.getByRole('button', { name: 'Scénario', exact: true }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
}

/** Tap on a phone, click elsewhere. */
async function press(page: Page, name: string): Promise<void> {
  const b = page.getByRole('toolbar', { name: 'Insérer' }).getByRole('button', { name, exact: true });
  if (isPhoneWidth(page)) await b.tap();
  else await b.click();
}

/** Text of the rendered lines (an empty line reads as "\n"). */
const editorLines = async (page: Page): Promise<string[]> => (await page.locator('.cm-line').allInnerTexts()).map((l) => l.replace(/\n$/, ''));

async function waitSaved(page: Page): Promise<void> {
  await expect(projectsButton(page)).toHaveAttribute('aria-label', /Enregistré$/, { timeout: 10_000 });
}

async function importScript(page: Page, name: string, text: string): Promise<void> {
  await page.getByLabel('Fichier de scénario à importer').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text, 'utf8') });
}

test('writes a complete scene with the insertion bar', async ({ page }) => {
  await openStory(page);
  await press(page, 'Scène');
  await page.keyboard.type('FORÊT');
  await page.keyboard.press('Escape');
  await press(page, 'Action');
  await page.keyboard.type('Le renard bleu s’approche du lac.');
  await press(page, 'Réplique');
  // Typed in lower case, written in capitals when the line is left.
  await page.keyboard.type('renard');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Il fait froid ce soir.');
  await press(page, 'Émotion');
  await page.keyboard.type('inquiet');
  await page.keyboard.press('Escape');
  await press(page, 'Transition');
  await page.keyboard.press('Escape');
  await expect.poll(() => editorLines(page)).toEqual([
    'INT. FORÊT — JOUR',
    '',
    'Le renard bleu s’approche du lac.',
    '',
    'RENARD',
    '(inquiet)',
    'Il fait froid ce soir.',
    '',
    'COUPE FRANCHE',
    '',
    '',
  ]);
  // The outline and the check list follow.
  if (isPhoneWidth(page)) await page.getByRole('button', { name: /^Plan · 1/ }).tap();
  const outline = page.getByRole('navigation', { name: 'Plan du scénario' });
  await expect(outline.getByText('INT. FORÊT — JOUR')).toBeVisible();
  await expect(outline.getByText(/RENARD/)).toBeVisible();
  // The undo button takes back the last insertion.
  await press(page, 'Annuler');
  await expect.poll(async () => (await editorLines(page)).includes('COUPE FRANCHE')).toBe(false);
});

test('Tab turns a line into a name, then goes to the dialogue', async ({ page }) => {
  test.skip(isPhoneWidth(page), 'keyboard shortcut for computers');
  await openStory(page);
  await page.locator('.cm-content').click();
  await page.keyboard.type('INT. CUISINE — JOUR');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Zoé');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Bonjour.');
  await expect.poll(() => editorLines(page)).toEqual(['INT. CUISINE — JOUR', '', 'ZOÉ', 'Bonjour.']);
});

test('reopening the app gives back the exact text and cursor', async ({ page }) => {
  await openStory(page);
  const text = 'Titre: Retour\r\n\r\nEXT. LAC — SOIR\r\n\r\nLe héron   attend.\r\n';
  await importScript(page, 'retour.txt', text);
  await expect.poll(() => editorLines(page)).toContain('EXT. LAC — SOIR');
  // Cursor just after "Le héron".
  await page.getByText('Le héron').click();
  await page.keyboard.press('Home');
  // The cursor is saved after a pause of the editor (250 ms), then of the
  // autosave (500 ms). Wait until the page shows "Enregistré" and nothing
  // has changed for 1.2 s since the last key and the last save state (a
  // fixed wait failed when the machine was busy).
  await projectsButton(page).evaluate((el) => {
    const w = window as unknown as { clapChangedAt: number };
    w.clapChangedAt = performance.now();
    new MutationObserver(() => {
      w.clapChangedAt = performance.now();
    }).observe(el, { attributes: true, attributeFilter: ['aria-label'] });
  });
  for (let i = 0; i < 'Le héron'.length; i++) await page.keyboard.press('ArrowRight');
  const lastKey = await page.evaluate(() => performance.now());
  await projectsButton(page).evaluate(
    (el, t) =>
      new Promise<void>((done) => {
        const check = (): void => {
          const w = window as unknown as { clapChangedAt: number };
          const quiet = performance.now() - Math.max(t, w.clapChangedAt) > 1200;
          if (quiet && (el.getAttribute('aria-label') ?? '').endsWith('Enregistré')) done();
          else setTimeout(check, 50);
        };
        check();
      }),
    lastKey,
  );
  await waitSaved(page);
  await page.reload();
  await page.getByRole('button', { name: 'Scénario', exact: true }).click();
  await page.locator('.cm-content').focus();
  await page.keyboard.type('§');
  await expect.poll(() => editorLines(page)).toContain('Le héron§   attend.');
  // The text kept its Windows line endings: export it to check.
  const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
    await page.getByText('Fichier', { exact: true }).click();
    await page.getByRole('button', { name: 'Exporter en .txt' }).click();
  })()]);
  const body = await (await file.createReadStream()).toArray();
  expect(Buffer.concat(body).toString('utf8')).toBe(text.replace('Le héron', 'Le héron§'));
});

test('imports and exports Fountain without changes', async ({ page }) => {
  await openStory(page);
  const source = exportFountain(generateScreenplay(11, 5));
  await importScript(page, 'film.fountain', source);
  const outline = page.getByRole('navigation', { name: 'Plan du scénario' });
  if (isPhoneWidth(page)) await page.getByRole('button', { name: /^Plan · / }).tap();
  await expect(outline.getByText(/scènes · environ/)).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
    await page.getByText('Fichier', { exact: true }).click();
    await page.getByRole('button', { name: 'Exporter en .fountain' }).click();
  })()]);
  expect(file.suggestedFilename()).toMatch(/\.fountain$/);
  const body = Buffer.concat(await (await file.createReadStream()).toArray()).toString('utf8');
  expect(body).toBe(source);
});

test('a character without a sheet can get one; sheets have their own undo', async ({ page }) => {
  await openStory(page);
  await importScript(page, 'a.txt', 'INT. TERRIER — NUIT\n\nHIBOU\nQui va là ?\n');
  if (isPhoneWidth(page)) await page.getByRole('button', { name: /^À vérifier · / }).tap();
  const item = page.getByRole('listitem').filter({ hasText: '« HIBOU » parle mais n’a pas de fiche.' });
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: 'Créer la fiche' }).click();
  await expect(item).toHaveCount(0);
  await page.getByRole('tab', { name: /Personnages/ }).click();
  // The new sheet is open.
  await expect(page.getByRole('button', { name: 'Hibou', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'timide' }).click();
  await expect(page.getByRole('button', { name: 'timide' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '↶ Annuler' }).click();
  await expect(page.getByRole('button', { name: 'timide' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: '↷ Rétablir' }).click();
  await expect(page.getByRole('button', { name: 'timide' })).toHaveAttribute('aria-pressed', 'true');
});

test('scenes can be reordered from the outline', async ({ page }) => {
  await openStory(page);
  await importScript(page, 'b.txt', 'INT. A — JOUR\n\nUn.\n\nINT. B — NUIT\n\nDeux.\n');
  if (isPhoneWidth(page)) await page.getByRole('button', { name: /^Plan · / }).tap();
  await page.getByRole('button', { name: 'Descendre la scène 1' }).click();
  await expect.poll(async () => (await editorLines(page)).filter((l) => l.startsWith('INT.'))).toEqual(['INT. B — NUIT', 'INT. A — JOUR']);
});

test('typing in a 200-scene screenplay stays fluid (no task over 50 ms)', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { clapLongTasks: number[]; clapMeasuring: boolean };
    w.clapLongTasks = [];
    w.clapMeasuring = false;
    new PerformanceObserver((list) => {
      if (!w.clapMeasuring) return;
      for (const e of list.getEntries()) w.clapLongTasks.push(e.duration);
    }).observe({ type: 'longtask', buffered: false });
  });
  await openStory(page);
  expect(await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('longtask'))).toBe(true);
  await importScript(page, 'long.txt', generateScreenplay(3, 200));
  if (isPhoneWidth(page)) await page.getByRole('button', { name: /^Plan · 200/ }).waitFor();
  else await expect(page.getByText('200 scènes', { exact: false })).toBeVisible();
  await page.locator('.cm-line').nth(5).click();
  await page.keyboard.press('End');
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    (window as unknown as { clapMeasuring: boolean }).clapMeasuring = true;
  });
  await page.keyboard.type(' Le vent se lève sur la plaine et personne ne bouge.', { delay: 30 });
  await page.waitForTimeout(800);
  const tasks = await page.evaluate(() => (window as unknown as { clapLongTasks: number[] }).clapLongTasks);
  expect(tasks, `long tasks: ${tasks.join(', ')}`).toEqual([]);
});

test('the Scénario section never scrolls sideways', async ({ page }) => {
  await openStory(page);
  await page.getByText('Fichier', { exact: true }).click();
  await page.getByRole('button', { name: 'Insérer un exemple' }).click();
  await expect(page.locator('.menu-items')).toBeHidden();
  await page.locator('.cm-line').nth(9).click();
  for (const tab of ['Scénario', 'Personnages', 'Lieux', 'Univers']) {
    await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
    const overflow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, x: window.scrollX }));
    expect(overflow, tab).toEqual({ doc: 0, x: 0 });
  }
});

test('Windows line endings: moving a scene puts the cursor on it', async ({ page }) => {
  await openStory(page);
  const scenes = Array.from({ length: 30 }, (_, i) => `INT. LIEU ${i + 1} — JOUR\r\n\r\nAction ${i + 1}.\r\n`).join('\r\n');
  await importScript(page, 'win.txt', scenes);
  if (isPhoneWidth(page)) await page.getByRole('button', { name: /^Plan · 30/ }).tap();
  await page.getByRole('button', { name: 'Descendre la scène 29' }).click();
  // Focus without a click keeps the editor's cursor.
  await page.locator('.cm-content').focus();
  await page.keyboard.type('§');
  await expect.poll(() => editorLines(page)).toContain('§INT. LIEU 29 — JOUR');
});

test('importing a file with other line endings can be undone', async ({ page }) => {
  await openStory(page);
  await importScript(page, 'a.txt', 'INT. A — JOUR\n\nPremier texte.\n');
  await expect.poll(() => editorLines(page)).toContain('Premier texte.');
  page.once('dialog', (d) => void d.accept());
  await importScript(page, 'b.txt', 'INT. B — NUIT\r\n\r\nSecond texte.\r\n');
  await expect.poll(() => editorLines(page)).toContain('Second texte.');
  await press(page, 'Annuler');
  await expect.poll(() => editorLines(page)).toContain('Premier texte.');
});
